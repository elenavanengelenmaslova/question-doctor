/**
 * Records the containment-flow design prototype (standalone HTML) to video + screenshots, on
 * desktop (1920x1080) and on a phone viewport (390x844).
 *   npx tsx scripts/record-prototype.mts [html] [out-name]
 * Flow: one sign-in screen (doors are the sign-in buttons) → exam screen with the zombie scare →
 * question entry → results. (Theme switches open the other prototypes; see check-prototypes.mts.)
 */
import { chromium, type Page } from "@playwright/test";
import { mkdirSync, renameSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const file = pathToFileURL(
  resolve(process.argv[2] ?? "../docs/kiroween/prototype/containment-flow.html"),
).href;
const name = process.argv[3] ?? "containment-flow";
const out = resolve("artifacts/prototypes");
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
type W = Window & { __show: (k: string) => void };

async function flow(page: Page, prefix: string) {
  const shot = (label: string) => page.screenshot({ path: `${out}/${prefix}-${label}.png` });
  const mobile = (page.viewportSize()?.width ?? 1920) < 760;
  await page.goto(file);
  await page.waitForTimeout(1500);
  await page.locator("#em").pressSequentially("demo@questiondoctor.example", { delay: 25 });
  await page.locator("#pw").pressSequentially("not-a-real-password", { delay: 25 });
  await shot("01-gate");
  const t0 = Date.now();
  await page.click("#gate .door.d1");
  await page.waitForTimeout(1300);
  await shot("02-zombie-over-exam");
  await page.waitForFunction(() => !document.getElementById("scare")!.classList.contains("on"), null, {
    timeout: 15000,
  });
  console.log(`${prefix}: click → usable exam screen in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await page.waitForTimeout(400);
  await shot("03-exam-ready");
  if (mobile) {
    await page.click("#sessionChip");
    await page.waitForTimeout(300);
  }
  // "Other…" reveals the free-text name and code fields
  await page.selectOption("#exPreset", "other");
  await page.waitForTimeout(300);
  await shot("05b-exam-other");
  // a preset fills in name, code and level
  await page.selectOption("#exPreset", "AIF-C01");
  await page.waitForTimeout(300);
  const level = await page.inputValue("#exLevel");
  console.log(`${prefix}: preset AIF-C01 → level ${level}, chip "${await page.textContent("#chipText")}"`);
  await shot("05c-exam-preset");
  if (mobile) await page.click("#sheetDone");
  await page
    .locator("#stem")
    .pressSequentially(
      "Which language-processing task should a team apply first to find recurring subjects?",
      { delay: 12 },
    );
  await page.click("#next");
  const answers = [
    "Topic modeling",
    "Sentiment analysis",
    "Text classification into defined categories",
    "Named-entity recognition",
  ];
  for (let i = 0; i < answers.length; i++)
    await page.locator(".opt .ans").nth(i).pressSequentially(answers[i]!, { delay: 12 });
  await page.locator(".opt .mark").nth(2).click();
  await page.waitForTimeout(300);
  await shot("06-answers");
  await page.locator("#next").evaluate((el) => (el as HTMLButtonElement).click());
  await page.evaluate(() => document.body.scrollTo(0, 0));
  await page.waitForTimeout(6800);
  await shot("07-result");
  await page.evaluate(() => (window as unknown as W).__show("fi"));
  await page.waitForTimeout(300);
  await page
    .locator("details.acc")
    .first()
    .evaluate((el) => ((el as HTMLDetailsElement).open = true));
  await page.locator("details.acc").first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await shot("08-findings");
}

{
  const ctx = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    recordVideo: { dir: out, size: { width: 1920, height: 1080 } },
  });
  const page = await ctx.newPage();
  await flow(page, `${name}-desktop`);
  await page.waitForTimeout(1000);
  const v = page.video();
  await ctx.close();
  const p = await v?.path();
  if (p) renameSync(p, `${out}/${name}.webm`);
}
{
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  await flow(await ctx.newPage(), `${name}-mobile`);
  await ctx.close();
}
await browser.close();
console.log("done");
