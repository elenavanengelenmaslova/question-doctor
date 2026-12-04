/**
 * Screenshots the Mad Scientist and Professional theme mockups (standalone HTML) on desktop and phone.
 *   npx tsx scripts/shoot-mockups.mts
 * Outputs: artifacts/prototypes/<theme>-<screen>-<device>.png
 */
import { chromium, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const out = resolve("artifacts/prototypes");
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
type W = Window & { __screen: (s: string) => void; __show: (k: string) => void };
const themes = { mad: "mad-scientist-mockup.html", pro: "pro-mockup.html" };

async function shots(page: Page, theme: string, device: string) {
  const shot = (label: string, fullPage = false) =>
    page.screenshot({ path: `${out}/${theme}-${label}-${device}.png`, fullPage });
  await page.goto(
    pathToFileURL(resolve("../docs/kiroween/prototype", themes[theme as keyof typeof themes])).href,
  );
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(800);
  await shot("1-entry");
  await page.evaluate(() => (window as unknown as W).__screen("results"));
  await page.evaluate(() => (window as unknown as W).__show("ov"));
  await page.waitForTimeout(500);
  await shot("2-results");
  await page.evaluate(() => {
    (window as unknown as W).__show("fi");
    const first = document.querySelector("details.acc") as HTMLDetailsElement;
    first.open = true;
  });
  await page.locator(".tabs").scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await shot("3-findings");
  await page.evaluate(() => (window as unknown as W).__show("cm"));
  await page.locator(".tabs").scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await shot("4-corrected");
}

for (const theme of Object.keys(themes)) {
  const desk = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  await shots(await desk.newPage(), theme, "desktop");
  await desk.close();
  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  await shots(await phone.newPage(), theme, "mobile");
  await phone.close();
}
await browser.close();
console.log("done");
