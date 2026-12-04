import { expect, test, type Page } from "@playwright/test";
import { signInDoor, stemField, watchPage, type DoorTheme } from "../support";

/**
 * Browser integration for the theme scares (task 2.3; Req 6.2–6.4). Built SPA + local proxy, real
 * video playback in the browser. Model: scripts/check-theme-switching.mts (the prototype check):
 * a switch into Containment Lab or Mad Scientist plays that theme's clip (visible, its time
 * advancing), the theme is applied, and Professional never shows a scare. No AWS, no cost.
 */
test.use({ reducedMotion: "no-preference" });

const SKIP = "click or Esc to skip";
const switchButton = (page: Page, name: string) =>
  page.getByRole("group", { name: "Theme" }).getByRole("button", { name, exact: true });

async function signIn(page: Page, door: DoorTheme) {
  await page.goto("/");
  await page.getByLabel("Email").fill("scares@local.test");
  await page.getByLabel("Password").fill("local-test-only");
  await page.getByRole("button", { name: signInDoor(door) }).click();
}

/** Samples the clip while the scare is on: did it show, and did its time move? */
async function observeScare(page: Page) {
  const scare = page.getByTestId("scare");
  await expect(scare).toBeVisible();
  const theme = await scare.getAttribute("data-scare-theme");
  const htmlDuring = await page.locator("html").getAttribute("data-theme");
  let maxTime = 0;
  let maxOpacity = 0;
  const start = Date.now();
  while (Date.now() - start < 9000) {
    const s = await page.evaluate(() => {
      const v = document.querySelector<HTMLVideoElement>("[data-testid=scare-clip]");
      return v
        ? { on: true, t: v.currentTime, o: Number(getComputedStyle(v).opacity) }
        : { on: false, t: 0, o: 0 };
    });
    if (!s.on) break;
    maxTime = Math.max(maxTime, s.t);
    maxOpacity = Math.max(maxOpacity, s.o);
    await page.waitForTimeout(100);
  }
  await expect(scare).toHaveCount(0);
  const result = { theme, htmlDuring, maxTime, maxOpacity, ms: Date.now() - start };
  test.info().annotations.push({ type: "scare", description: JSON.stringify(result) });
  return result;
}

test.describe("integration: theme scares", () => {
  test("door and top-bar switches: a clip per scary theme, none for Professional", async ({ page }) => {
    const w = watchPage(page);
    await signIn(page, "Containment Lab");
    const door = await observeScare(page);
    expect(door, JSON.stringify(door)).toMatchObject({ theme: "containment", htmlDuring: "containment" });
    expect(door.maxTime).toBeGreaterThan(1);
    expect(door.maxOpacity).toBeGreaterThan(0.5);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "containment");

    // The question being entered survives every switch (Req 6.4).
    const stem = stemField(page);
    await stem.fill("Which service stores objects?");

    for (const [name, id] of [
      ["Mad Scientist", "mad"],
      ["Containment Lab", "containment"],
      ["Mad Scientist", "mad"],
    ] as const) {
      await switchButton(page, name).click();
      const r = await observeScare(page);
      expect(r, `${name}: ${JSON.stringify(r)}`).toMatchObject({ theme: id, htmlDuring: id });
      expect(r.maxTime, name).toBeGreaterThan(1);
      expect(r.maxOpacity, name).toBeGreaterThan(0.5);
      await expect(page.locator("html")).toHaveAttribute("data-theme", id);
      await expect(switchButton(page, name)).toHaveAttribute("aria-pressed", "true");
    }

    await switchButton(page, "Professional").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "pro");
    await page.waitForTimeout(400);
    await expect(page.getByTestId("scare")).toHaveCount(0);
    await expect(stem).toHaveValue("Which service stores objects?");
    expect(w.consoleErrors).toEqual([]);
  });

  test("Skip button and Esc end the scare with the new theme applied; focus comes back", async ({ page }) => {
    await signIn(page, "Professional");
    await expect(stemField(page)).toBeVisible();
    await expect(page.getByTestId("scare")).toHaveCount(0);

    await switchButton(page, "Containment Lab").click();
    const skip = page.getByRole("button", { name: SKIP });
    await expect(skip).toBeFocused();
    await skip.click();
    await expect(page.getByTestId("scare")).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "containment");
    await expect(switchButton(page, "Containment Lab")).toBeFocused();

    await switchButton(page, "Mad Scientist").click();
    await expect(page.getByTestId("scare")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("scare")).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "mad");
    await expect(switchButton(page, "Mad Scientist")).toBeFocused();
  });

  test("Professional door: no scare", async ({ page }) => {
    await signIn(page, "Professional");
    await expect(stemField(page)).toBeVisible();
    await page.waitForTimeout(400);
    await expect(page.getByTestId("scare")).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "pro");
  });
});

test.describe("integration: theme scares under reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("no scare on any switch; the theme applies at once", async ({ page }) => {
    await signIn(page, "Mad Scientist");
    await expect(stemField(page)).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "mad");
    await switchButton(page, "Containment Lab").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "containment");
    await page.waitForTimeout(400);
    await expect(page.getByTestId("scare")).toHaveCount(0);
  });
});
