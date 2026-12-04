/**
 * Records just the sign-in through one door and the scare that follows (desktop 1920x1080).
 *   npx tsx scripts/record-door.mts [containment|mad|pro]
 * Output: artifacts/prototypes/door-<theme>.webm
 */
import { chromium } from "@playwright/test";
import { mkdirSync, renameSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const theme = process.argv[2] ?? "mad";
const out = resolve("artifacts/prototypes");
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const ctx = await browser.newContext({
  viewport: { width: 1920, height: 1080 },
  recordVideo: { dir: out, size: { width: 1920, height: 1080 } },
});
const page = await ctx.newPage();
await page.goto(pathToFileURL(resolve("../docs/kiroween/prototype/containment-flow.html")).href);
await page.waitForTimeout(1200);
await page.fill("#em", "demo@questiondoctor.example");
await page.fill("#pw", "not-a-real-password");
await page.waitForTimeout(600);
const t0 = Date.now();
await page.click(`#gate .door[data-theme="${theme}"]`);
// the door swings for ~330 ms before the scare starts (Professional has no scare)
if (theme !== "pro")
  await page.waitForFunction(() => document.getElementById("scare")!.classList.contains("on"), null, {
    timeout: 5000,
  });
await page.waitForFunction(() => !document.getElementById("scare")!.classList.contains("on"), null, {
  timeout: 15000,
});
console.log(`door ${theme}: click → usable exam screen in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
await page.waitForTimeout(1200);
const v = page.video();
await ctx.close();
const p = await v?.path();
if (p) renameSync(p, `${out}/door-${theme}.webm`);
await browser.close();
