import { expect, test, type Page } from "@playwright/test";
import { LEXICON } from "../../src/themes/lexicon";
import { loadSample, localSignIn, markStem, submitQuestion, watchPage } from "../support";

/**
 * Results screen (task 4.3, Req 9.2) in the browser: the built SPA and the real proxy in front of
 * the mock upstream, whose COMPLETED bodies are the real stored reports in tests/fixtures. Each of
 * the three verdicts is shown in each theme; the tabs work by keyboard; a 390 px phone never
 * scrolls the page sideways on any tab.
 */
const SCENARIOS = [
  { marker: undefined, verdict: "REPAIRED", tiles: 5, keyCard: false, proposal: true },
  { marker: "[mock:unresolved]", verdict: "UNRESOLVED", tiles: 6, keyCard: true, proposal: true },
  { marker: "[mock:review-only]", verdict: "REVIEW_ONLY", tiles: 5, keyCard: false, proposal: false },
] as const;
const THEMES = [
  ["Containment Lab", "containment"],
  ["Mad Scientist", "mad"],
  ["Professional", "pro"],
] as const;
const TABS = ["overview", "findings", "fix", "evidence"] as const;
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };

async function expectSelected(page: Page, sel: (typeof TABS)[number]) {
  for (const t of TABS) {
    await expect(page.getByTestId(`tab-${t}`)).toHaveAttribute("aria-selected", String(t === sel));
    await expect(page.getByTestId(`tab-${t}`)).toHaveAttribute("tabindex", t === sel ? "0" : "-1");
  }
  await expect(page.getByTestId(`tab-${sel}`)).toBeFocused();
  await expect(page.getByTestId(`panel-${sel}`)).toBeVisible();
}

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const s of SCENARIOS) {
  test(`results: ${s.verdict} in every theme, tabs by keyboard, no sideways scroll at 390 px`, async ({
    page,
  }) => {
    const w = watchPage(page);
    await page.setViewportSize(DESKTOP);
    await page.goto("/");
    await localSignIn(page);
    await loadSample(page, "wrong-key");
    if (s.marker) await markStem(page, s.marker);
    await submitQuestion(page);
    await expect(page.getByTestId("verdict-raw")).toHaveText(s.verdict, { timeout: 20_000 });

    for (const [button, theme] of THEMES) {
      const L = LEXICON[theme];
      await page.setViewportSize(DESKTOP);
      await page.getByRole("button", { name: button }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

      // hero: the themed word with the backend's value next to it
      await expect(page.getByTestId("verdict")).toContainText(L.verdict[s.verdict]);
      await expect(page.getByTestId("verdict-raw")).toHaveText(s.verdict);
      await expect(page.getByTestId("key-change")).toHaveCount(s.keyCard ? 1 : 0);
      await expect(page.getByRole("tablist", { name: L.tabsLabel })).toBeVisible();

      // tabs by keyboard: arrows wrap, Home / End jump; roving tabindex
      await page.getByTestId("tab-overview").click();
      await expectSelected(page, "overview");
      await expect(page.getByTestId("overview").locator(".res-tile")).toHaveCount(s.tiles);
      await page.keyboard.press("ArrowRight");
      await expectSelected(page, "findings");
      await page.keyboard.press("End");
      await expectSelected(page, "evidence");
      await page.keyboard.press("ArrowRight");
      await expectSelected(page, "overview");
      await page.keyboard.press("ArrowLeft");
      await expectSelected(page, "evidence");
      await page.keyboard.press("Home");
      await expectSelected(page, "overview");

      // a tile opens its finding
      await page.getByTestId("overview").locator(".res-tile").first().click();
      await expect(page.getByTestId("tab-findings")).toHaveAttribute("aria-selected", "true");
      await expect(page.locator('.res-acc[data-open="true"]')).toHaveCount(1);
      await page.locator('.res-acc[data-open="true"] .res-readmore').click(); // close it again

      await page.getByTestId("tab-fix").click();
      await expect(page.getByTestId(s.proposal ? "proposed-question" : "no-proposal")).toBeVisible();

      // phone: no tab makes the page scroll sideways
      await page.setViewportSize(PHONE);
      for (const t of TABS) {
        await page.getByTestId(`tab-${t}`).click();
        await expect(page.getByTestId(`panel-${t}`)).toBeVisible();
        expect(await sideways(page), `${theme} ${t} at 390 px`).toBeLessThanOrEqual(0);
      }
      await page.getByTestId("tab-overview").click();
    }
    expect(w.consoleErrors).toEqual([]);
    expect(w.failedRequests).toEqual([]);
  });
}
