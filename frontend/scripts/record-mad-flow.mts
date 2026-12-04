/**
 * Records the Mad Scientist prototype end to end (desktop 1920x1080 video + screenshots, phone screenshots):
 * sign in through the Mad Scientist door → scientist scare → 2-step entry → progress → results.
 *   npx tsx scripts/record-mad-flow.mts
 */
import { chromium, type Page } from "@playwright/test";
import { mkdirSync, renameSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const file = pathToFileURL(resolve("../docs/kiroween/prototype/mad-scientist-flow.html")).href;
const out = resolve("artifacts/prototypes");
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
type W = Window & { __show: (k: string) => void };

async function flow(page: Page, prefix: string) {
  const shot = (label: string) => page.screenshot({ path: `${out}/${prefix}-${label}.png` });
  const mobile = (page.viewportSize()?.width ?? 1920) < 760;
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(file);
  await page.evaluate(() => localStorage.clear());
  await page.waitForTimeout(1200);
  await page.locator("#em").pressSequentially("demo@questiondoctor.example", { delay: 20 });
  await page.locator("#pw").pressSequentially("not-a-real-password", { delay: 20 });
  await shot("01-gate");
  const t0 = Date.now();
  await page.click("#gate .door.d2");
  await page.waitForFunction(() => document.getElementById("scare")!.classList.contains("on"), null, {
    timeout: 5000,
  });
  await page.waitForTimeout(2300);
  await shot("02-scare");
  await page.waitForFunction(() => !document.getElementById("scare")!.classList.contains("on"), null, {
    timeout: 15000,
  });
  console.log(`${prefix}: click → usable lab in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await page.waitForTimeout(400);
  await shot("03-lab");
  if (mobile) await page.click("#chip");
  await page.selectOption("#exPreset", "AIF-C01");
  console.log(
    `${prefix}: preset → level ${await page.inputValue("#exLevel")}, chip "${await page.textContent("#chipText")}"`,
  );
  if (mobile) await page.click("#sheetDone");
  await page.click("#next");
  console.log(`${prefix}: empty stem → "${await page.textContent("#err")}"`);
  await page.click("#example");
  await page.waitForTimeout(300);
  await shot("04-question");
  await page.click("#next");
  await page.waitForTimeout(300);
  await shot("05-answers");
  await page.locator("#next").evaluate((el) => (el as HTMLButtonElement).click());
  await page.waitForTimeout(2500);
  await shot("06-progress");
  await page.waitForSelector("#results:not(.hidden)", { timeout: 10000 });
  await page.waitForTimeout(700);
  await page.evaluate(() => scrollTo(0, 0));
  await shot("07-result");
  await page.evaluate(() => (window as unknown as W).__show("fi"));
  await page
    .locator("details.acc")
    .first()
    .evaluate((el) => ((el as HTMLDetailsElement).open = true));
  await page.locator(".tabs").scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await shot("08-findings");
  await page.evaluate(() => (window as unknown as W).__show("cm"));
  await page.locator(".tabs").scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await shot("09-transplant");
  console.log(`${prefix}: page errors: ${errors.length ? errors.join(" | ") : "none"}`);
}

{
  const ctx = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    recordVideo: { dir: out, size: { width: 1920, height: 1080 } },
  });
  const page = await ctx.newPage();
  await flow(page, "mad-flow-desktop");
  await page.waitForTimeout(800);
  const v = page.video();
  await ctx.close();
  const p = await v?.path();
  if (p) renameSync(p, `${out}/mad-flow.webm`);
}
{
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  await flow(await ctx.newPage(), "mad-flow-mobile");
  await ctx.close();
}
await browser.close();
console.log("done");
