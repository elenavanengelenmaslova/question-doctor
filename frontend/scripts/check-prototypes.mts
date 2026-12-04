/**
 * Checks the three linked prototypes: every door and every top-bar switch lands on the right theme's
 * layout, with that theme's scare (none for Professional), and the Professional flow runs to a result.
 *   npx tsx scripts/check-prototypes.mts
 * Screenshots: artifacts/prototypes/check-*.png
 */
import { chromium, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const dir = resolve("../docs/kiroween/prototype");
const url = (f: string) => pathToFileURL(resolve(dir, f)).href;
const out = resolve("artifacts/prototypes");
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
let failures = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${what}`);
  if (!ok) failures++;
};
const file = (p: Page) => decodeURIComponent(new URL(p.url()).pathname.split("/").pop() ?? "");
const visible = (p: Page, sel: string) => p.locator(sel).first().isVisible();
const scareOn = (p: Page) =>
  p.evaluate(() => document.getElementById("scare")?.classList.contains("on") ?? false);
const waitScareOff = (p: Page) =>
  p.waitForFunction(() => !document.getElementById("scare")?.classList.contains("on"), null, {
    timeout: 15000,
  });

async function signIn(p: Page, start: string, door: string) {
  await p.goto(url(start));
  await p.fill("#em", "demo@questiondoctor.example");
  await p.fill("#pw", "not-a-real-password");
  await p.click(`#gate .door.${door}`);
  await p.waitForTimeout(900);
}

const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
const errors: string[] = [];
p.on("pageerror", (e) => errors.push(`${file(p)}: ${e.message}`));

// doors on the Containment sign-in screen
await signIn(p, "containment-flow.html", "d1");
check(
  file(p) === "containment-flow.html" && (await visible(p, "#exam")) && (await scareOn(p)),
  "Containment door → Containment layout + zombie scare",
);
await waitScareOff(p);
await p.screenshot({ path: `${out}/check-1-containment.png` });

await signIn(p, "containment-flow.html", "d2");
check(
  file(p) === "mad-scientist-flow.html" &&
    (await visible(p, "#lab")) &&
    !(await visible(p, "#gate")) &&
    (await scareOn(p)),
  "Mad Scientist door → Mad Scientist layout + scientist scare (no second sign-in)",
);
await waitScareOff(p);
await p.screenshot({ path: `${out}/check-2-mad.png` });

await signIn(p, "containment-flow.html", "d3");
check(
  file(p) === "pro-mockup.html" && (await visible(p, "#entry")) && (await p.locator("#scare").count()) === 0,
  "Professional door → Professional layout, no scare",
);
await p.screenshot({ path: `${out}/check-3-pro.png` });

// the same doors on the Mad Scientist sign-in screen
await signIn(p, "mad-scientist-flow.html", "d1");
check(
  file(p) === "containment-flow.html" && (await visible(p, "#exam")) && (await scareOn(p)),
  "Mad Scientist sign-in, Containment door → Containment layout + zombie",
);
await waitScareOff(p);
await signIn(p, "mad-scientist-flow.html", "d3");
check(file(p) === "pro-mockup.html", "Mad Scientist sign-in, Professional door → Professional layout");

// Professional flow end to end
await p.click("#next");
check(
  (await p.textContent("#err"))?.includes("Enter the question") ?? false,
  "Pro: empty question is refused",
);
await p.click("#example");
await p.click("#next");
await p.click("#next");
await p.waitForSelector("#results:not(.hidden)", { timeout: 8000 });
check(
  (await p.textContent("#results .alert h2")) === "Repaired",
  "Pro: entry → progress → result shows Repaired",
);
await p.screenshot({ path: `${out}/check-4-pro-result.png` });

// top-bar switches
await p.click('.segc a:has-text("Mad Scientist")');
await p.waitForTimeout(700);
check(
  file(p) === "mad-scientist-flow.html" && (await visible(p, "#lab")) && (await scareOn(p)),
  "Pro top bar → Mad Scientist layout + scare",
);
await waitScareOff(p);
await p.click('.seg a:has-text("CONTAIN")');
await p.waitForTimeout(700);
check(
  file(p) === "containment-flow.html" && (await visible(p, "#exam")) && (await scareOn(p)),
  "Mad Scientist top bar → Containment layout + zombie",
);
await waitScareOff(p);
await p.click('.seg span[data-t="pro"]');
await p.waitForTimeout(500);
check(
  file(p) === "pro-mockup.html" && (await p.locator("#scare").count()) === 0,
  "Containment top bar → Professional, no scare",
);
await p.click('.who a:has-text("Sign out")');
await p.waitForTimeout(400);
check(file(p) === "containment-flow.html" && (await visible(p, "#gate")), "Sign out → door screen");

check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(" | ")}` : ""}`);
await browser.close();
console.log(failures ? `${failures} FAILED` : "all passed");
process.exit(failures ? 1 : 0);
