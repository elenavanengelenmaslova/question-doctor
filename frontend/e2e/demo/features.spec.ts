import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { LEXICON } from "../../src/themes/lexicon";
import { loadSample, localSignIn, markStem, NEXT, stemField, submitQuestion } from "../support";

/**
 * Per-feature demo recordings (Phase 4.1). These run against the LOCAL mock stack, and every
 * video opens with a card that says so: the results shown are stored real inspection outputs
 * replayed by the mock API, not a live run. The live walkthrough is demo/walkthrough.spec.ts.
 *
 * Output: artifacts/demos/NN-<feature>.webm and .png (git-ignored).
 */
const OUT = "artifacts/demos";
mkdirSync(OUT, { recursive: true });

async function card(page: Page, title: string, subtitle: string, ms = 2500) {
  await page.evaluate(
    ([t, s]) => {
      const d = document.createElement("div");
      d.id = "demo-card";
      d.setAttribute(
        "style",
        "position:fixed;inset:0;z-index:99999;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(10,10,10,.92);color:#f5f5f5;font:600 44px system-ui;text-align:center;padding:40px",
      );
      d.innerHTML = `<div>${t}</div><div style="font:400 24px system-ui;margin-top:18px;opacity:.85">${s}</div>`;
      document.body.appendChild(d);
    },
    [title, subtitle],
  );
  await page.waitForTimeout(ms);
  await page.evaluate(() => document.getElementById("demo-card")?.remove());
}

const LOCAL = "Local demo · mock API replaying stored real inspection outputs · not a live run";

async function finish(page: Page, name: string) {
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: false });
  await page.waitForTimeout(1200);
  const video = page.video();
  await page.close();
  await video?.saveAs(`${OUT}/${name}.webm`);
}

async function signedIn(page: Page) {
  await page.goto("/");
  await localSignIn(page);
}

async function runToVerdict(page: Page, marker?: string) {
  await loadSample(page, "wrong-key");
  if (marker) await markStem(page, marker);
  await submitQuestion(page);
  await expect(page.getByTestId("verdict-raw")).toBeVisible({ timeout: 20_000 });
}

test("01 question submission", async ({ page }) => {
  await signedIn(page);
  await card(page, "Feature A · Question submission", LOCAL);
  await page.getByRole("button", { name: NEXT }).click();
  await expect(page.getByText(LEXICON.containment.errEmptyQuestion)).toBeVisible();
  await page.waitForTimeout(1500);
  await loadSample(page, "wrong-key");
  await page.getByText("Reference material").scrollIntoViewIfNeeded();
  await page.waitForTimeout(1200);
  await stemField(page).scrollIntoViewIfNeeded();
  await expect(stemField(page)).not.toBeEmpty();
  await finish(page, "01-question-submission");
});

test("02 inspection progress", async ({ page }) => {
  await signedIn(page);
  await card(page, "Feature B · Inspection progress", LOCAL);
  await loadSample(page, "wrong-key");
  await submitQuestion(page);
  await expect(page.getByTestId("inspection-id")).toBeVisible();
  await expect(page.getByTestId("inspection-status")).toHaveText(/ACCEPTED|RUNNING/);
  await page.screenshot({ path: `${OUT}/02-inspection-progress-running.png` });
  await expect(page.getByTestId("verdict-raw")).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("inspection-status").scrollIntoViewIfNeeded();
  await finish(page, "02-inspection-progress");
});

test("03 inspection findings", async ({ page }) => {
  await signedIn(page);
  await card(page, "Feature C · Inspection findings", LOCAL);
  await runToVerdict(page);
  await page.getByTestId("verdict").scrollIntoViewIfNeeded();
  await page.waitForTimeout(1500);
  await page.getByTestId("overview").scrollIntoViewIfNeeded();
  await page.waitForTimeout(2000);
  await page.getByTestId("tab-findings").click();
  await page.locator(".res-readmore").first().click();
  await page.waitForTimeout(1500);
  await page.mouse.wheel(0, 700);
  await page.waitForTimeout(1500);
  await finish(page, "03-inspection-findings");
});

test("04 question repair and revalidation", async ({ page }) => {
  await signedIn(page);
  await card(page, "Feature D · Repair and revalidation", LOCAL);
  await runToVerdict(page);
  await page.getByTestId("tab-fix").click();
  await page.getByTestId("repair").scrollIntoViewIfNeeded();
  await page.waitForTimeout(2500);
  await page.getByTestId("revalidation").scrollIntoViewIfNeeded();
  await page.waitForTimeout(2000);
  await page.getByTestId("repair").scrollIntoViewIfNeeded();
  await finish(page, "04-question-repair");
});

test("05 theme switching", async ({ page }) => {
  await signedIn(page);
  await card(page, "Feature E · Three themes, one inspection", LOCAL);
  await runToVerdict(page);
  await page.getByTestId("verdict").scrollIntoViewIfNeeded();
  for (const [name, theme] of [
    ["Mad Scientist", "mad"],
    ["Professional", "pro"],
    ["Containment Lab", "containment"],
  ] as const) {
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await page.screenshot({ path: `${OUT}/05-theme-${theme}.png` });
  }
  await finish(page, "05-theme-switching");
});
