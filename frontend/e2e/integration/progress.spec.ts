import { expect, test, type Page } from "@playwright/test";
import { fill, LEXICON, type ThemeId } from "../../src/themes/lexicon";
import { loadSample, localSignIn, signInDoor, watchPage, type DoorTheme } from "../support";

/**
 * Task 4.1 (Req 9.1): the themed progress in the built SPA behind the real proxy, while the mock
 * upstream's inspection runs (ACCEPTED → RUNNING → COMPLETED, one step per poll), then the result.
 * The integration project runs with reduced motion; one test opts back in to check that motion
 * runs where it may.
 */
const THEMES: [ThemeId, DoorTheme][] = [
  ["containment", "Containment Lab"],
  ["mad", "Mad Scientist"],
  ["pro", "Professional"],
];

async function submit(page: Page, theme: ThemeId) {
  const L = LEXICON[theme];
  await loadSample(page, "wrong-key");
  await page.getByRole("button", { name: L.next }).click();
  await page.getByRole("button", { name: L.submit }).click();
}

const animationOf = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => getComputedStyle(el).animationName);

for (const [theme, door] of THEMES) {
  const L = LEXICON[theme];

  test(`${theme}: progress follows the reported status, then the result`, async ({ page }) => {
    const w = watchPage(page);
    await page.goto("/");
    await localSignIn(page, `progress-${theme}@local.test`, signInDoor(door));
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await submit(page, theme);

    const progress = page.getByTestId("progress");
    await expect(progress.getByRole("heading", { name: L.progressTitle })).toBeVisible();
    const visual = page.getByTestId("progress-visual");
    await expect(visual).toHaveClass(new RegExp(`progress-visual-${theme}`));
    await expect(visual).toHaveAttribute("data-motion", "reduced");

    // RUNNING is reported on the second poll: the run stage is active, the picture at its level
    await expect(page.getByTestId("inspection-status")).toHaveText("RUNNING", { timeout: 10_000 });
    await expect(page.getByTestId("stage-1")).toHaveAttribute("data-state", "active");
    await expect(visual).toHaveAttribute("data-stage", "running");
    await expect(page.getByTestId("progress-live")).toHaveText(fill(L.srStatus, { status: "RUNNING" }));
    await expect(page.getByTestId("progress-elapsed")).toContainText(L.kvElapsed);
    if (theme !== "pro")
      expect(await animationOf(page, theme === "mad" ? ".flask-bubble" : ".jar-bub")).toBe("none");

    // COMPLETED: compact progress, both stages done, the result below
    await expect(page.getByTestId("verdict-raw")).toHaveText("REPAIRED", { timeout: 20_000 });
    await expect(progress).toHaveAttribute("data-compact", "true");
    await expect(page.getByTestId("stage-1")).toHaveAttribute("data-state", "done");
    await expect(visual).toHaveCount(0);
    await expect(page.getByTestId("progress-live")).toHaveText(fill(L.srStatus, { status: "COMPLETED" }));
    expect(w.consoleErrors).toEqual([]);
    expect(w.failedRequests).toEqual([]);
  });
}

test.describe("with motion allowed", () => {
  test.use({ reducedMotion: "no-preference" });

  test("pro: the spinner and the bar move while the inspection runs, and stop at the result", async ({
    page,
  }) => {
    await page.goto("/");
    await localSignIn(page, "progress-motion@local.test", signInDoor("Professional"));
    await submit(page, "pro");
    await expect(page.getByTestId("inspection-status")).toHaveText("RUNNING", { timeout: 10_000 });
    const visual = page.getByTestId("progress-visual");
    await expect(visual).toHaveAttribute("data-motion", "full");
    expect(await animationOf(page, ".progress-visual-pro .loader")).toBe("qd-spin");
    expect(await animationOf(page, ".progress-visual-pro .progress-bar > span")).toBe("qd-slide");
    await expect(page.getByTestId("verdict-raw")).toHaveText("REPAIRED", { timeout: 20_000 });
    await expect(visual).toHaveCount(0);
  });
});
