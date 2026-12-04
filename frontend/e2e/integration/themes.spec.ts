import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { explanationItems } from "../../server/narrator";
import type { InspectionStatusResponse } from "../../src/domain/types";
import { correctedQuestionText } from "../../src/results/copyText";
import { SAMPLES } from "../../src/samples/samples";
import { fill, LEXICON, type ThemeId } from "../../src/themes/lexicon";
import { measureContrast, type ContrastRow } from "../contrast";
import { borrowedOnScreen } from "../lexiconScan";
import {
  GATE_TITLE,
  loadSample,
  localSignIn,
  signInDoor,
  stemField,
  watchPage,
  type DoorTheme,
} from "../support";

/**
 * Task 6.2 (Req 6.2, 6.4, 6.6, 7.2, 7.3, 9.4, 11.2) in the built SPA behind the real proxy and the
 * mock upstream, whose COMPLETED body is the stored tests/fixtures/repaired.json:
 *  - per theme, the whole flow (Gate → entry steps 1 and 2 → progress → results → copy → next),
 *    with the lexicon's screen scan on every screen and state, and the question shown verbatim;
 *  - every ordered pair of themes switched from the top bar with motion on;
 *  - WCAG AA text contrast of the exam and results screens per theme.
 * The narrator flag is turned on in the browser and /api/narrate answers each item with its own
 * original text, so the narrator bar is on screen without inventing any narrated wording.
 */
const THEMES: [ThemeId, DoorTheme][] = [
  ["containment", "Containment Lab"],
  ["mad", "Mad Scientist"],
  ["pro", "Professional"],
];
const DOOR: Record<ThemeId, DoorTheme> = {
  containment: "Containment Lab",
  mad: "Mad Scientist",
  pro: "Professional",
};

const repaired = JSON.parse(
  readFileSync(new URL("../../tests/fixtures/repaired.json", import.meta.url), "utf8"),
) as InspectionStatusResponse;
type Question = {
  stem: string;
  options: { id: string; text: string; isCorrect: boolean; explanation?: string }[];
};
const report = repaired.report as unknown as { original: Question; proposal: { question: Question } };
const ITEMS = explanationItems(repaired.report as Parameters<typeof explanationItems>[0]);
const SAMPLE = SAMPLES.find((s) => s.id === "wrong-key")!.draft;

async function narratorOnWithOriginalWording(page: Page) {
  await page.route("**/api/config", (route) =>
    route.fulfill({ json: { signUp: true, google: false, narrator: true } }),
  );
  await page.route("**/api/narrate", async (route) => {
    const body = route.request().postDataJSON() as { theme: string };
    await route.fulfill({
      json: { theme: body.theme, items: Object.fromEntries(ITEMS.map((i) => [i.id, i.text])), fellBack: [] },
    });
  });
}

/** Scans the screen and records which state was scanned, so a failure names the screen. */
async function expectClean(page: Page, theme: ThemeId, screen: string) {
  expect(await borrowedOnScreen(page, theme), `${theme}: ${screen}`).toEqual([]);
}

/**
 * The text of `el` as painted (innerText applies CSS such as text-transform), with the parts that
 * are not the question's own words hidden while it is read: removed diff words, badges, option
 * letters, key marks and option explanations.
 */
const paintedText = (page: Page, selector: string) =>
  page.locator(selector).evaluate((el) => {
    const hide = Array.from(
      el.querySelectorAll<HTMLElement>("del, .badge, .res-opt-id, .key-mark, .res-opt-ex"),
    );
    const before = hide.map((h) => h.style.display);
    hide.forEach((h) => (h.style.display = "none"));
    const text = (el as HTMLElement).innerText.replace(/\s+/g, " ").trim();
    hide.forEach((h, i) => (h.style.display = before[i]!));
    return text;
  });
const norm = (s: string) => s.replace(/\s+/g, " ").trim();

/** Req 7.3: the question and its options are shown exactly as given, in every theme. */
async function expectVerbatim(page: Page, testId: string, q: Question) {
  const root = `[data-testid="${testId}"]`;
  expect(await paintedText(page, `${root} > p`), `${testId} stem`).toBe(norm(q.stem));
  for (const o of q.options) {
    const li = `${root} li[data-option="${o.id}"]`;
    expect(await paintedText(page, li), `${testId} option ${o.id}`).toBe(norm(o.text));
    if (o.explanation)
      expect(norm(await page.locator(`${li} .res-opt-ex`).innerText()), `${testId} ${o.id} explanation`).toBe(
        norm(o.explanation),
      );
  }
}

/** A field's value is the typed text and is not restyled by the theme (no upper-casing). */
async function expectPlainField(page: Page, selector: string, value: string) {
  const field = page.locator(selector);
  await expect(field).toHaveValue(value);
  expect(await field.evaluate((e) => getComputedStyle(e).textTransform), selector).toBe("none");
}

for (const [theme, door] of THEMES) {
  const L = LEXICON[theme];
  const narrated = theme !== "pro";

  test(`${theme}: full flow, no borrowed words on any screen, the question verbatim`, async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000);
    const w = watchPage(page);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize({ width: 1280, height: 900 });
    await narratorOnWithOriginalWording(page);
    const narrateCalls: string[] = [];
    page.on("request", (r) => {
      if (new URL(r.url()).pathname === "/api/narrate") narrateCalls.push(r.postDataJSON().theme);
    });

    // Gate: sign in, and create an account with its errors shown
    await page.goto("/");
    await expect(page.getByRole("heading", { name: GATE_TITLE })).toBeVisible();
    await expect(page.getByRole("radio", { name: "Create an account" })).toBeVisible();
    await expectClean(page, theme, "Gate, sign in");
    await page.getByRole("radio", { name: "Create an account" }).check();
    await page.getByRole("button", { name: `Create account: ${door} theme` }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    await expectClean(page, theme, "Gate, create account with errors");
    await page.getByRole("radio", { name: "Sign in" }).check();
    await localSignIn(page, `themes-${theme}@local.test`, signInDoor(door));
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

    // Entry step 1 with its error, and the exam session panel with every field revealed
    await page.getByRole("button", { name: L.next }).click();
    await expect(page.getByText(L.errEmptyQuestion)).toBeVisible();
    const preset = page.locator("#field-session-preset");
    await preset.selectOption("other");
    await page.locator("#field-session-level").selectOption("other");
    await page.locator(".session-more > summary").click();
    await expect(page.locator("#field-session-examName")).toBeVisible();
    await expect(page.locator("#field-session-levelText")).toBeVisible();
    await expect(page.locator("#field-session-styleGuidelines")).toBeVisible();
    await expectClean(page, theme, "entry step 1 with error, exam session panel fully open");
    await preset.selectOption("SAA-C03");
    await expect(page.locator("#field-session-level")).toHaveValue("ASSOCIATE");

    // Entry step 2 with an explanation and the extras open; the question as typed, unstyled
    await loadSample(page, "wrong-key");
    await expectPlainField(page, "#field-stem", SAMPLE.stem);
    await page.getByRole("button", { name: L.next }).click();
    for (const [i, o] of SAMPLE.options.entries())
      await expectPlainField(page, `[id="field-options.${i}.text"]`, o.text);
    const explain = page.getByRole("button", { name: fill(L.explainToggle, { letter: "A" }) });
    if ((await explain.getAttribute("aria-expanded")) === "false") await explain.click();
    const extras = page.locator("details.extras");
    if (!(await extras.evaluate((d) => (d as HTMLDetailsElement).open)))
      await extras.locator("> summary").click();
    await expect(page.getByRole("button", { name: L.addNote })).toBeVisible();
    await expectClean(page, theme, "entry step 2 with explanation and extras open");

    // Progress
    await page.getByRole("button", { name: L.submit }).click();
    await expect(page.getByTestId("inspection-status")).toHaveText("RUNNING", { timeout: 10_000 });
    await expect(page.getByTestId("progress")).toBeVisible();
    await expectClean(page, theme, "progress while RUNNING");

    // Results: every tab, every read more open, the narrator bar in both wordings
    await expect(page.getByTestId("verdict-raw")).toHaveText("REPAIRED", { timeout: 20_000 });
    const bar = page.getByTestId("narrator-bar");
    if (narrated) await expect(bar).toHaveAttribute("data-status", "ready");
    else await expect(bar).toHaveCount(0);
    for (const tab of ["overview", "findings", "fix", "evidence"]) {
      await page.getByTestId(`tab-${tab}`).click();
      await expect(page.getByTestId(`panel-${tab}`)).toBeVisible();
      if (tab === "findings") {
        const closed = page.locator('.res-readmore[aria-expanded="false"]');
        while ((await closed.count()) > 0) await closed.first().click();
        expect(await page.locator('.res-readmore[aria-expanded="true"]').count()).toBeGreaterThan(0);
      }
      await expectClean(page, theme, `results, ${tab} tab`);
    }
    if (narrated) {
      await bar.getByRole("button", { name: L.showOriginal }).click();
      await expect(bar).toHaveAttribute("data-wording", "original");
      await expectClean(page, theme, "results, narrator bar showing the original wording");
      // positive control: the same screen read as Professional does show this theme's words
      const control = await borrowedOnScreen(page, "pro");
      expect(control.length, "the scan sees themed words").toBeGreaterThan(0);
      if (theme === "containment")
        expect(control.some((f) => f.includes(LEXICON.containment.verdict.REPAIRED))).toBe(true);
    }
    expect(narrateCalls).toEqual(narrated ? [theme] : []);

    // Req 7.3: original and corrected question exactly as the backend sent them
    await page.getByTestId("tab-fix").click();
    await expectVerbatim(page, "original-question", report.original);
    await expectVerbatim(page, "proposed-question", report.proposal.question);
    await expect(page.locator('[data-testid="original-question"] [data-narrated]')).toHaveCount(0);
    await expect(page.locator('[data-testid="proposed-question"] [data-narrated]')).toHaveCount(0);

    // Copy, then next question (the exam session stays)
    await page.getByTestId("copy-fix").click();
    await expect(page.getByTestId("copy-live")).toHaveText(L.copied);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      correctedQuestionText(report.proposal.question as Parameters<typeof correctedQuestionText>[0], {
        correct: L.copyCorrectMark,
        explanation: L.copyExplanation,
      }),
    );
    await page.getByTestId("next-question").click();
    await expect(page.getByTestId("results")).toHaveCount(0);
    await expect(stemField(page)).toHaveValue("");
    await expect(preset).toHaveValue("SAA-C03");
    await expectClean(page, theme, "entry after next question");
    expect(w.consoleErrors).toEqual([]);
    expect(w.failedRequests).toEqual([]);
  });
}

test.describe("integration: switching every pair of themes with scares", () => {
  test.use({ reducedMotion: "no-preference" });
  const switchButton = (page: Page, theme: ThemeId) =>
    page.getByRole("group", { name: "Theme" }).getByRole("button", { name: DOOR[theme], exact: true });

  test("all six ordered pairs: a scare for Containment Lab and Mad Scientist, none for Professional", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const w = watchPage(page);
    await page.goto("/");
    await page.getByLabel("Email").fill("pairs@local.test");
    await page.getByLabel("Password").fill("local-test-only");
    await page.getByRole("button", { name: signInDoor("Containment Lab") }).click();
    await expect(page.getByTestId("scare")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("scare")).toHaveCount(0);
    const draft = "Which service stores objects durably? (typed before the switches)";
    await stemField(page).fill(draft);
    // c→p, p→m, m→c, c→m, m→p, p→c: every ordered pair once
    const path: ThemeId[] = ["pro", "mad", "containment", "mad", "pro", "containment"];
    let from: ThemeId = "containment";
    for (const to of path) {
      const pair = `${from} → ${to}`;
      await switchButton(page, to).click();
      if (to === "pro") {
        await expect(page.locator("html"), pair).toHaveAttribute("data-theme", "pro");
        await page.waitForTimeout(400);
        await expect(page.getByTestId("scare"), pair).toHaveCount(0);
      } else {
        const scare = page.getByTestId("scare");
        await expect(scare, pair).toBeVisible();
        await expect(scare, pair).toHaveAttribute("data-scare-theme", to);
        // the theme is applied while the screen is dark
        await expect(page.locator("html"), pair).toHaveAttribute("data-theme", to);
        await expect(page.getByTestId("scare-clip"), pair).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(scare, pair).toHaveCount(0);
      }
      await expect(page.locator("html"), pair).toHaveAttribute("data-theme", to);
      await expect(switchButton(page, to), pair).toHaveAttribute("aria-pressed", "true");
      await expect(stemField(page), pair).toHaveValue(draft);
      expect(await page.evaluate(() => localStorage.getItem("qd.theme")), pair).toBe(to);
      from = to;
    }
    expect(w.consoleErrors).toEqual([]);
  });
});

/**
 * WCAG AA text contrast (1.4.3) of the exam and results screens per theme, on the computed styles
 * (e2e/contrast.ts, the helper the Gate check uses). Full WCAG validation still needs manual testing
 * with assistive technologies.
 */
test.describe("integration: shell contrast (WCAG AA)", () => {
  for (const [theme, door] of THEMES) {
    const L = LEXICON[theme];
    test(`${theme}: every visible text on the exam and results screens meets AA`, async ({ page }, info) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width: 1280, height: 900 });
      await narratorOnWithOriginalWording(page);
      await page.goto("/");
      await localSignIn(page, `contrast-${theme}@local.test`, signInDoor(door));
      const rows: (ContrastRow & { screen: string })[] = [];
      const take = async (screen: string) =>
        rows.push(...(await measureContrast(page, "#root *")).map((r) => ({ ...r, screen })));
      await page.getByRole("button", { name: L.next }).click(); // step 1 with its error
      await page.locator(".session-more > summary").click();
      await take("exam step 1");
      await loadSample(page, "wrong-key");
      await page.getByRole("button", { name: L.next }).click();
      const extras = page.locator("details.extras");
      if (!(await extras.evaluate((d) => (d as HTMLDetailsElement).open)))
        await extras.locator("> summary").click();
      await take("exam step 2");
      await page.getByRole("button", { name: L.submit }).click();
      await expect(page.getByTestId("inspection-status")).toHaveText("RUNNING", { timeout: 10_000 });
      await take("progress");
      await expect(page.getByTestId("verdict-raw")).toHaveText("REPAIRED", { timeout: 20_000 });
      if (theme !== "pro")
        await expect(page.getByTestId("narrator-bar")).toHaveAttribute("data-status", "ready");
      for (const tab of ["overview", "findings", "fix", "evidence"]) {
        await page.getByTestId(`tab-${tab}`).click();
        if (tab === "findings") {
          const closed = page.locator('.res-readmore[aria-expanded="false"]');
          while ((await closed.count()) > 0) await closed.first().click();
        }
        await take(`results ${tab}`);
      }
      const unique = [...new Map(rows.map((r) => [`${r.selector}|${r.text}`, r])).values()];
      await info.attach(`shell-contrast-${theme}.json`, {
        body: JSON.stringify(unique, null, 2),
        contentType: "application/json",
      });
      const failing = unique.filter((r) => r.ratio < r.need);
      expect(failing).toEqual([]);
      expect(unique.length).toBeGreaterThan(40);
    });
  }
});
