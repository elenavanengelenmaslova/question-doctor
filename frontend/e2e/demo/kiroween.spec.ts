import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { expect, test, type Page } from "@playwright/test";
import { LEXICON, type ThemeId } from "../../src/themes/lexicon";
import { signInDoor, stemField } from "../support";

/**
 * Kiroween demo, recorded ONLINE against the real inspection API and the real narrator (paid: three
 * inspections plus narrator calls; owner-approved 2026-12-04). The app is the local build of the same
 * code (the preview URL is blocked by a DNS filter on the recording network). Nothing is mocked.
 * Each real wait is marked on screen and its start/end written to artifacts/demos/kiroween-marks.json,
 * so the video build can fast-forward exactly those segments; the badge shows the real duration.
 */
const OUT = "artifacts/demos";
mkdirSync(OUT, { recursive: true });

type Q = { theme: ThemeId; preset: string; format: "SINGLE_ANSWER" | "MULTIPLE_ANSWER"; stem: string; options: { text: string; correct: boolean }[] };
const QUESTIONS: Q[] = [
  {
    theme: "containment",
    preset: "SAA-C03",
    format: "SINGLE_ANSWER",
    stem: "A web application runs on several Amazon EC2 instances behind an Application Load Balancer. Users lose their session when a request reaches a different instance. Where should the application store session state so that any instance can serve any request?",
    options: [
      { text: "Amazon ElastiCache", correct: false },
      { text: "The instance store of each EC2 instance", correct: true },
      { text: "An Amazon EBS gp3 volume attached to each instance", correct: false },
      { text: "Amazon S3 Glacier Flexible Retrieval", correct: false },
    ],
  },
  {
    theme: "mad",
    preset: "DVA-C02",
    format: "MULTIPLE_ANSWER",
    stem: "Which TWO actions reduce cold start latency for an AWS Lambda function written in Java?",
    options: [
      { text: "Enable Lambda SnapStart", correct: true },
      { text: "Increase the function timeout", correct: true },
      { text: "Use provisioned concurrency", correct: false },
      { text: "Add more environment variables", correct: false },
      { text: "Increase the memory allocation", correct: false },
    ],
  },
  {
    theme: "pro",
    preset: "CLF-C02",
    format: "SINGLE_ANSWER",
    stem: "Which AWS service keeps an audit trail of the API calls made in an AWS account?",
    options: [
      { text: "AWS CloudTrail", correct: true },
      { text: "Amazon CloudWatch", correct: false },
      { text: "AWS Config", correct: false },
      { text: "AWS X-Ray", correct: false },
    ],
  },
];
const THEME_NAME: Record<ThemeId, string> = { containment: "Containment Lab", mad: "Mad Scientist", pro: "Professional" };

function judges() {
  const raw = readFileSync(`${homedir()}/.questiondoctor/judges-credentials`, "utf8");
  const kv = Object.fromEntries(
    raw.split("\n").filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]),
  );
  return { email: kv.QD_JUDGES_EMAIL as string, password: kv.QD_JUDGES_PASSWORD as string };
}

const beat = (page: Page, ms = 900) => page.waitForTimeout(ms);

async function badge(page: Page, text: string | null) {
  await page.evaluate((t) => {
    let d = document.getElementById("demo-ff");
    if (!t) return d?.remove();
    if (!d) {
      d = document.createElement("div");
      d.id = "demo-ff";
      d.setAttribute("style", "position:fixed;right:24px;bottom:24px;z-index:99999;background:rgba(0,0,0,.85);color:#fff;font:600 22px system-ui;padding:12px 18px;border-radius:10px;pointer-events:none");
      document.body.appendChild(d);
    }
    d.textContent = t;
  }, text);
}

async function enterQuestion(page: Page, q: Q) {
  const L = LEXICON[q.theme];
  await page.locator("#field-session-preset").selectOption(q.preset);
  await beat(page, 700);
  await stemField(page).fill(q.stem);
  await beat(page, 900);
  await page.locator(`.format-choice:has(input[value="${q.format}"])`).click();
  await beat(page, 700);
  await page.getByRole("button", { name: L.next }).click();
  await beat(page, 700);
  while ((await page.locator('[data-testid^="option-"]').count()) < q.options.length) await page.locator("#add-answer").click();
  for (const [i, o] of q.options.entries()) {
    await page.locator(`[id="field-options.${i}.text"]`).fill(o.text);
    await beat(page, 350);
  }
  for (const [i, o] of q.options.entries()) {
    const mark = page.getByTestId(`option-${i}`).locator('input[type="radio"], input[type="checkbox"]');
    if (o.correct) await mark.check({ force: true });
  }
  await beat(page, 1000);
}

async function runAndWait(page: Page, q: Q, marks: Record<string, unknown>[], n: number) {
  const L = LEXICON[q.theme];
  await page.getByRole("button", { name: L.submit }).click();
  await expect(page.getByTestId("inspection-status")).toHaveText(/ACCEPTED|RUNNING/, { timeout: 30_000 });
  await beat(page, 1500);
  const start = Date.now();
  await badge(page, "⏩ waiting for the real agent run: fast-forwarded in this video");
  const ffStart = (start - T0) / 1000;
  await expect(page.getByTestId("inspection-status")).toHaveText(/COMPLETED|FAILED/, { timeout: 300_000 });
  const realMs = Date.now() - start;
  const ffEnd = (Date.now() - T0) / 1000;
  const m = Math.floor(realMs / 60000), s = Math.round((realMs % 60000) / 1000);
  await badge(page, `⏩ fast-forwarded: real wait ${m}m ${String(s).padStart(2, "0")}s`);
  await beat(page, 2500);
  await badge(page, null);
  const id = (await page.getByTestId("inspection-id").innerText()).trim();
  const status = (await page.getByTestId("inspection-status").innerText()).trim();
  const verdict = status === "COMPLETED" ? (await page.getByTestId("verdict-raw").innerText()).trim() : null;
  marks.push({ n, theme: q.theme, format: q.format, inspectionId: id, status, verdict, ffStart, ffEnd, realWaitMs: realMs });
  return status;
}

async function showResults(page: Page, q: Q, last: boolean) {
  const L = LEXICON[q.theme];
  await page.getByTestId("results").scrollIntoViewIfNeeded();
  await beat(page, 3500);
  for (const tab of ["overview", "findings", "fix"]) {
    await page.getByTestId(`tab-${tab}`).click();
    await beat(page, 600);
    if (tab === "findings") {
      const more = page.locator('.res-readmore[aria-expanded="false"]').first();
      if (await more.count()) await more.click();
    }
    await page.getByTestId(`panel-${tab}`).scrollIntoViewIfNeeded();
    await beat(page, tab === "fix" ? 5000 : 4000);
  }
  if (q.theme !== "pro") {
    const bar = page.getByTestId("narrator-bar");
    if (await bar.count()) {
      await bar.scrollIntoViewIfNeeded();
      await expect(bar).toHaveAttribute("data-status", /ready|unavailable|limited/, { timeout: 30_000 }).catch(() => {});
      const toggle = bar.getByRole("button", { name: L.showOriginal });
      if (await toggle.count()) {
        await toggle.click();
        await beat(page, 2500);
        await toggle.click();
        await beat(page, 1200);
      }
    }
  }
  if (last && (await page.getByTestId("copy-fix").count())) {
    await page.getByTestId("copy-fix").scrollIntoViewIfNeeded();
    await page.getByTestId("copy-fix").click();
    await beat(page, 2500);
  }
}

let T0 = 0;
test("kiroween demo: judges sign-in, three themes, three real inspections", async ({ page, context }) => {
  T0 = Date.now();
  test.setTimeout(20 * 60_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const marks: Record<string, unknown>[] = [];
  const { email, password } = judges();

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Who will examine your question tonight?" })).toBeVisible();
  await beat(page, 2500);
  await page.getByLabel("Email").fill(email);
  await beat(page, 600);
  await page.getByLabel("Password").fill(password);
  await beat(page, 900);
  await page.getByRole("button", { name: signInDoor("Containment Lab") }).click();
  await expect(stemField(page)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("scare")).toHaveCount(0, { timeout: 15_000 });
  await beat(page, 1200);

  for (const [n, q] of QUESTIONS.entries()) {
    if (n > 0) {
      await page.getByTestId("next-question").scrollIntoViewIfNeeded();
      await page.getByTestId("next-question").click();
      await beat(page, 800);
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
      await page.getByRole("group", { name: "Theme" }).getByRole("button", { name: THEME_NAME[q.theme], exact: true }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", q.theme, { timeout: 15_000 });
      await expect(page.getByTestId("scare")).toHaveCount(0, { timeout: 15_000 });
      await beat(page, 1200);
    }
    await enterQuestion(page, q);
    if (process.env.DEMO_DRY === "1") { await expect(page.getByRole("button", { name: LEXICON[q.theme].submit })).toBeEnabled(); return; }
    const status = await runAndWait(page, q, marks, n + 1);
    if (status === "COMPLETED") await showResults(page, q, n === QUESTIONS.length - 1);
    else await beat(page, 4000);
    writeFileSync(`${OUT}/kiroween-marks.json`, JSON.stringify(marks, null, 2));
  }
  await beat(page, 1500);
});
