import { expect, test, type Page } from "@playwright/test";
import { LEXICON } from "../../src/themes/lexicon";
import { loadSample, localSignIn, NEXT, SUBMIT, watchPage } from "../support";

/**
 * Task 3.2 (Req 8.3, 6.6): the exam session panel beside the form on wide screens and as a bottom
 * sheet at 390 px, in the built SPA behind the real proxy (mock upstream).
 */
const L = LEXICON.containment;

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe("integration: exam session panel", () => {
  test("wide screen: side panel beside the form, presets fill the level, kept after a reload and sent", async ({
    page,
  }) => {
    const w = watchPage(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    await localSignIn(page);

    const panel = page.getByRole("complementary", { name: L.sessionTitle });
    await expect(panel).toBeVisible();
    const form = await page.getByLabel(L.questionLabel).boundingBox();
    const side = await panel.boundingBox();
    expect(side!.x).toBeGreaterThanOrEqual(form!.x + form!.width); // beside, not below

    await page.getByLabel(L.examLabel, { exact: true }).selectOption("SAA-C03");
    await expect(page.getByLabel(L.levelLabel, { exact: true })).toHaveValue("ASSOCIATE");
    await page.getByLabel(L.levelLabel, { exact: true }).selectOption("other");
    await page.getByLabel(L.levelTextLabel).fill("first-year university");
    await expect(page.getByTestId("session-chip")).toContainText("SAA-C03");
    await noHorizontalScroll(page);

    await page.waitForFunction(() => localStorage.getItem("qd.examSession")?.includes("first-year"));
    await page.reload();
    await expect(page.getByLabel(L.examLabel, { exact: true })).toHaveValue("SAA-C03");
    await expect(page.getByLabel(L.levelTextLabel)).toHaveValue("first-year university");

    await loadSample(page, "wrong-key");
    const sent = page.waitForRequest((r) => r.url().endsWith("/api/inspections") && r.method() === "POST");
    await page.getByRole("button", { name: NEXT }).click();
    await page.getByRole("button", { name: SUBMIT }).click();
    expect((await sent).postDataJSON().examContext).toMatchObject({
      examName: "AWS Certified Solutions Architect – Associate",
      examCode: "SAA-C03",
      styleGuidelines: "Target level: first-year university.",
    });
    expect(w.consoleErrors).toEqual([]);
  });

  test("390 px: the panel is a bottom sheet opened from the chip; Esc and Done close it", async ({
    page,
  }) => {
    const w = watchPage(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await localSignIn(page);

    await expect(page.getByRole("complementary", { name: L.sessionTitle })).toBeHidden();
    await noHorizontalScroll(page);
    const chip = page.getByTestId("session-chip");
    await expect(chip).toHaveAttribute("aria-expanded", "false");

    await chip.click();
    const sheet = page.getByRole("dialog", { name: L.sessionTitle });
    await expect(sheet).toBeVisible();
    await expect(chip).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByLabel(L.examLabel, { exact: true })).toBeFocused();
    const box = (await sheet.boundingBox())!;
    expect(Math.round(box.y + box.height)).toBe(844); // docked to the bottom
    expect(box.width).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe("hidden");
    await noHorizontalScroll(page);

    // focus stays inside: Shift+Tab from the first field lands on Done
    await page.keyboard.press("Shift+Tab");
    await expect(page.getByRole("button", { name: L.sessionDone })).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(chip).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe("");

    await chip.click();
    await page.getByLabel(L.examLabel, { exact: true }).selectOption("other");
    await expect(page.getByLabel(L.examNameLabel)).toBeFocused();
    await page.getByLabel(L.examNameLabel).fill("Grade 10 biology final");
    await page.getByRole("button", { name: L.sessionDone }).click();
    await expect(sheet).toBeHidden();
    await expect(chip).toContainText("Grade 10 biology final");
    await noHorizontalScroll(page);
    expect(w.consoleErrors).toEqual([]);
  });
});
