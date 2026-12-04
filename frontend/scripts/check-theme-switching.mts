/**
 * Switches themes repeatedly from the top bar and checks that every switch to Containment or Mad
 * Scientist really plays that theme's clip (video visible and its time advancing), and that
 * Professional never shows a scare.
 *   npx tsx scripts/check-theme-switching.mts [chromium|webkit]
 */
import { chromium, webkit, type Page } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const engine = process.argv[2] === "webkit" ? webkit : chromium;
const browser = await engine.launch(process.argv[2] === "webkit" ? {} : {});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
let failures = 0;
const file = (p: Page) => new URL(p.url()).pathname.split("/").pop();

// sample the clip while the scare is on: was it visible, and did its time move?
async function observeScare(p: Page, videoId: string) {
  const start = Date.now();
  await p
    .waitForFunction(() => document.getElementById("scare")?.classList.contains("on"), null, {
      timeout: 4000,
    })
    .catch(() => {});
  let maxTime = 0,
    maxOpacity = 0;
  while (Date.now() - start < 9000) {
    const s = await p.evaluate((id) => {
      const v = document.getElementById(id) as HTMLVideoElement | null;
      return {
        on: document.getElementById("scare")?.classList.contains("on") ?? false,
        t: v?.currentTime ?? 0,
        o: v ? +getComputedStyle(v).opacity : 0,
      };
    }, videoId);
    maxTime = Math.max(maxTime, s.t);
    maxOpacity = Math.max(maxOpacity, s.o);
    if (!s.on && Date.now() - start > 500) break;
    await p.waitForTimeout(100);
  }
  return { played: maxTime > 1, seen: maxOpacity > 0.5, maxTime };
}

async function switchTo(
  label: string,
  click: () => Promise<void>,
  expectFile: string,
  videoId: string | null,
) {
  await click();
  await page.waitForLoadState("load");
  await page.waitForTimeout(150);
  const onFile = file(page) === expectFile;
  if (!videoId) {
    const scare = await page.locator("#scare").count();
    const ok = onFile && scare === 0;
    console.log(`${ok ? "PASS" : "FAIL"}  ${label} → ${file(page)} · no scare`);
    if (!ok) failures++;
    return;
  }
  const r = await observeScare(page, videoId);
  const ok = onFile && r.played && r.seen;
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${label} → ${file(page)} · clip played to ${r.maxTime.toFixed(1)} s, visible ${r.seen}`,
  );
  if (!ok) failures++;
}

const dir = resolve("../docs/kiroween/prototype");
await page.goto(pathToFileURL(resolve(dir, "containment-flow.html")).href);
await page.fill("#em", "demo@questiondoctor.example");
await page.fill("#pw", "not-a-real-password");
await switchTo("door Containment", () => page.click("#gate .door.d1"), "containment-flow.html", "zombie");

const toMadFromContain = () => page.click('.seg span[data-t="mad"]');
const toProFromContain = () => page.click('.seg span[data-t="pro"]');
const toContainFromMad = () => page.click('.seg a:has-text("CONTAIN")');
const toProFromMad = () => page.click('.seg a:has-text("PRO")');
const toContainFromPro = () => page.click('.segc a:has-text("Containment")');
const toMadFromPro = () => page.click('.segc a:has-text("Mad Scientist")');

for (let round = 1; round <= 2; round++) {
  await switchTo(`round ${round}: Containment → Mad`, toMadFromContain, "mad-scientist-flow.html", "sci");
  await switchTo(`round ${round}: Mad → Containment`, toContainFromMad, "containment-flow.html", "zombie");
  await switchTo(`round ${round}: Containment → Pro`, toProFromContain, "pro-mockup.html", null);
  await switchTo(`round ${round}: Pro → Mad`, toMadFromPro, "mad-scientist-flow.html", "sci");
  await switchTo(`round ${round}: Mad → Pro`, toProFromMad, "pro-mockup.html", null);
  await switchTo(`round ${round}: Pro → Containment`, toContainFromPro, "containment-flow.html", "zombie");
}
// browser Back button: the previous theme's page comes back from memory and must replay its scare
await switchTo("Containment → Mad (before Back)", toMadFromContain, "mad-scientist-flow.html", "sci");
await switchTo("Back button", () => page.goBack().then(() => {}), "containment-flow.html", "zombie");
await switchTo("Forward button", () => page.goForward().then(() => {}), "mad-scientist-flow.html", "sci");
console.log(errors.length ? `page errors: ${errors.join(" | ")}` : "no page errors");
await browser.close();
console.log(failures ? `${failures} FAILED` : "all passed");
process.exit(failures ? 1 : 0);
