import { readFileSync } from "node:fs";
import { expect, test, type Page, type Request, type Route } from "@playwright/test";
import { explanationItems } from "../../server/narrator";
import { splitReadMore } from "../../src/results/resultsView";
import { LEXICON, type ThemeId } from "../../src/themes/lexicon";
import { loadSample, localSignIn, signInDoor, submitQuestion } from "../support";

/**
 * Narrator bar (task 5.2, Req 10.6–10.7) in the browser: built SPA + real proxy + mock upstream.
 * The local stack has no model, so the browser's narrator flag is turned on with page.route and
 * /api/narrate is stubbed here, answering with the real server's item ids for the stored report the
 * mock upstream serves (tests/fixtures/repaired.json). The 503 case uses the real proxy, whose
 * narrator is switched off in this project.
 */
const repaired = JSON.parse(
  readFileSync(new URL("../../tests/fixtures/repaired.json", import.meta.url), "utf8"),
) as { report: unknown };
const ITEMS = explanationItems(repaired.report as Parameters<typeof explanationItems>[0]);
const narrated = (theme: string, id: string) => `Narrated ${theme} note for ${id}.`;
const FIRST = ITEMS[0]!;
/** The first slot of FIRST is its Overview tile, which shows the "read more" summary. */
const ORIGINAL_SUMMARY = splitReadMore(FIRST.text).summary;

async function narratorFlagOn(page: Page) {
  await page.route("**/api/config", (route) =>
    route.fulfill({ json: { signUp: true, google: false, narrator: true } }),
  );
}

/** Stubs /api/narrate; returns the request bodies it saw. */
async function stubNarrate(page: Page) {
  const bodies: { inspectionId: string; theme: string }[] = [];
  await page.route("**/api/narrate", async (route) => {
    const body = route.request().postDataJSON() as { inspectionId: string; theme: string };
    bodies.push(body);
    await route.fulfill({
      json: {
        theme: body.theme,
        items: Object.fromEntries(ITEMS.map((i) => [i.id, narrated(body.theme, i.id)])),
        fellBack: [],
      },
    });
  });
  return bodies;
}

const slot = (page: Page, id: string) => page.locator(`[data-narration-id="${id}"]`).first();

async function switchTo(page: Page, name: string, theme: ThemeId) {
  await page.getByRole("button", { name }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
}

test("containment and mad are narrated, the toggle restores the original, Professional asks nothing", async ({
  page,
}) => {
  await narratorFlagOn(page);
  const bodies = await stubNarrate(page);
  await page.goto("/");
  await localSignIn(page);
  await loadSample(page, "wrong-key");
  await submitQuestion(page);
  await expect(page.getByTestId("verdict-raw")).toHaveText("REPAIRED", { timeout: 20_000 });

  const bar = page.getByTestId("narrator-bar");
  await expect(bar).toHaveAttribute("data-status", "ready");
  await expect(bar.getByRole("status")).toContainText(LEXICON.containment.narratedOn);
  await expect(slot(page, FIRST.id)).toHaveText(narrated("containment", FIRST.id));
  expect(bodies).toHaveLength(1);
  expect(bodies[0]!.theme).toBe("containment");
  expect(Object.keys(bodies[0]!).sort()).toEqual(["inspectionId", "theme"]);
  // never narrated: the question and the verdict code
  await expect(page.locator("[data-narrated]", { hasText: "REPAIRED" })).toHaveCount(0);

  // show original wording: every slot back to the backend's text, nothing narrated
  const toggle = bar.getByRole("button", { name: LEXICON.containment.showOriginal });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("[data-narrated]")).toHaveCount(0);
  await expect(slot(page, FIRST.id)).toHaveText(ORIGINAL_SUMMARY);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");

  await switchTo(page, "Mad Scientist", "mad");
  await expect(bar.getByRole("status")).toContainText(LEXICON.mad.narratedOn);
  await expect(slot(page, FIRST.id)).toHaveText(narrated("mad", FIRST.id));
  expect(bodies.map((b) => b.theme)).toEqual(["containment", "mad"]);

  await switchTo(page, "Professional", "pro");
  await expect(page.getByTestId("narrator-bar")).toHaveCount(0);
  await expect(page.locator("[data-narrated]")).toHaveCount(0);

  // back to a voice already fetched: no new request
  await switchTo(page, "Containment Lab", "containment");
  await expect(slot(page, FIRST.id)).toHaveText(narrated("containment", FIRST.id));
  expect(bodies).toHaveLength(2);
});

test("Professional from the Gate sends no narrate request", async ({ page }) => {
  await narratorFlagOn(page);
  const narrateRequests: Request[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/narrate") narrateRequests.push(r);
  });
  await page.goto("/");
  await localSignIn(page, "tester@local.test", signInDoor("Professional"));
  await loadSample(page, "wrong-key");
  await page.getByRole("button", { name: LEXICON.pro.next }).click();
  await page.getByRole("button", { name: LEXICON.pro.submit }).click();
  await expect(page.getByTestId("verdict-raw")).toHaveText("REPAIRED", { timeout: 20_000 });
  await expect(page.getByTestId("results")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByTestId("narrator-bar")).toHaveCount(0);
  expect(narrateRequests).toHaveLength(0);
});

test("a 503 from the real proxy keeps the original wording with a plain note", async ({ page }) => {
  await narratorFlagOn(page);
  const statuses: number[] = [];
  page.on("response", (r) => {
    if (new URL(r.url()).pathname === "/api/narrate") statuses.push(r.status());
  });
  await page.goto("/");
  await localSignIn(page);
  await loadSample(page, "wrong-key");
  await submitQuestion(page);
  await expect(page.getByTestId("verdict-raw")).toHaveText("REPAIRED", { timeout: 20_000 });
  const bar = page.getByTestId("narrator-bar");
  await expect(bar).toHaveAttribute("data-status", "unavailable");
  await expect(bar.getByRole("status")).toContainText(LEXICON.containment.narrationUnavailable);
  await expect(bar.getByRole("button")).toHaveCount(0);
  await expect(page.locator("[data-narrated]")).toHaveCount(0);
  await expect(slot(page, FIRST.id)).toHaveText(ORIGINAL_SUMMARY);
  expect(statuses).toEqual([503]);
});

// Req 10.7: every other way the narrator can fail keeps the original wording. The route stands in
// for the server: a 429 (narration limit), a request that never completes (timed out / aborted in
// the network), and a 200 in which every item fell back (the model's text failed validation).
const FALLBACKS = [
  {
    name: "a 429 (narration limit)",
    status: "limited",
    note: (t: "containment" | "mad") => LEXICON[t].narrationLimited,
    answer: (route: Route) =>
      route.fulfill({ status: 429, json: { error: "Too many narrations. Please try again later." } }),
  },
  {
    name: "a timed-out request",
    status: "unavailable",
    note: (t: "containment" | "mad") => LEXICON[t].narrationUnavailable,
    answer: (route: Route) => route.abort("timedout"),
  },
  {
    name: "an answer where every item fell back",
    status: "unavailable",
    note: (t: "containment" | "mad") => LEXICON[t].narrationUnavailable,
    answer: (route: Route) => {
      const body = route.request().postDataJSON() as { theme: string };
      return route.fulfill({
        json: {
          theme: body.theme,
          items: Object.fromEntries(ITEMS.map((i) => [i.id, i.text])),
          fellBack: ITEMS.map((i) => i.id),
        },
      });
    },
  },
] as const;
for (const f of FALLBACKS) {
  test(`${f.name} keeps the original wording with a plain note, in both voices`, async ({ page }) => {
    await narratorFlagOn(page);
    let calls = 0;
    await page.route("**/api/narrate", (route) => {
      calls++;
      return f.answer(route);
    });
    await page.goto("/");
    await localSignIn(page);
    await loadSample(page, "wrong-key");
    await submitQuestion(page);
    await expect(page.getByTestId("verdict-raw")).toHaveText("REPAIRED", { timeout: 20_000 });
    for (const [name, theme] of [
      ["Containment Lab", "containment"],
      ["Mad Scientist", "mad"],
    ] as const) {
      if (theme !== "containment") await switchTo(page, name, theme);
      const bar = page.getByTestId("narrator-bar");
      await expect(bar).toHaveAttribute("data-status", f.status);
      await expect(bar.getByRole("status")).toContainText(f.note(theme));
      await expect(bar.getByRole("button")).toHaveCount(0);
      await expect(page.locator("[data-narrated]")).toHaveCount(0);
      await expect(slot(page, FIRST.id)).toHaveText(ORIGINAL_SUMMARY);
    }
    // The result itself is untouched.
    await expect(page.getByTestId("verdict-raw")).toHaveText("REPAIRED");
    expect(calls).toBe(2);
  });
}
