import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { deployedSignIn, loadSample, submitQuestion } from "../support";

/**
 * The final Kiroween walkthrough, recorded ONLINE: the deployed Amplify preview, the demo user,
 * and the real QuestionDoctor backend. Nothing is mocked and the inspection wait is real time.
 * Output: artifacts/demos/final-walkthrough.webm (+ chapter screenshots). Converted to MP4 with
 * scripts/make-final-video.sh.
 */
const OUT = "artifacts/demos";
mkdirSync(OUT, { recursive: true });

async function card(page: Page, title: string, subtitle: string, ms = 3000) {
  await page.evaluate(
    ([t, s]) => {
      const d = document.createElement("div");
      d.id = "demo-card";
      d.setAttribute(
        "style",
        "position:fixed;inset:0;z-index:99999;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(8,8,8,.94);color:#f5f5f5;font:600 46px system-ui;text-align:center;padding:40px",
      );
      d.innerHTML = `<div>${t}</div><div style="font:400 26px system-ui;margin-top:20px;opacity:.85;max-width:1400px">${s}</div>`;
      document.body.appendChild(d);
    },
    [title, subtitle],
  );
  await page.waitForTimeout(ms);
  await page.evaluate(() => document.getElementById("demo-card")?.remove());
}

async function caption(page: Page, text: string) {
  await page.evaluate((t) => {
    let d = document.getElementById("demo-caption");
    if (!d) {
      d = document.createElement("div");
      d.id = "demo-caption";
      d.setAttribute(
        "style",
        "position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:99998;background:rgba(0,0,0,.82);color:#fff;font:500 24px system-ui;padding:12px 22px;border-radius:10px;max-width:1500px;text-align:center",
      );
      document.body.appendChild(d);
    }
    d.textContent = t;
  }, text);
}

async function glide(page: Page, testId: string, pause = 3500) {
  await page.getByTestId(testId).evaluate((el) => el.scrollIntoView({ behavior: "smooth", block: "start" }));
  await page.waitForTimeout(pause);
}

test("final walkthrough (live)", async ({ page }) => {
  await page.goto("/?theme=containment");
  await card(
    page,
    "QuestionDoctor · Kiroween 2026",
    "Live recording: AWS Amplify preview + the real QuestionDoctor agent on Amazon Bedrock AgentCore. Nothing is mocked; waits are real time.",
    4500,
  );

  await caption(page, "Containment Lab theme. Sign in with the demo account (Amplify Gen 3 auth).");
  await deployedSignIn(page);

  await caption(
    page,
    "Specimen intake: an AWS AI Practitioner question whose answer key is wrong, plus one reference note.",
  );
  await loadSample(page, "wrong-key");
  await page.waitForTimeout(3500);
  await page.getByText("Reference material").scrollIntoViewIfNeeded();
  await page.waitForTimeout(2500);

  await caption(page, "Submit: HTTP 202, then the page polls the inspection status.");
  await submitQuestion(page);
  await expect(page.getByTestId("inspection-id")).not.toBeEmpty();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
  await caption(page, "The agent reviews, repairs and revalidates the question. Real time, no fast-forward.");
  await expect(page.getByTestId("inspection-status")).toHaveText(/COMPLETED|FAILED/, {
    timeout: 5 * 60 * 1000,
  });
  await page.screenshot({ path: `${OUT}/final-01-completed.png` });
  if ((await page.getByTestId("inspection-status").textContent()) === "FAILED") {
    await caption(
      page,
      "This inspection FAILED on the backend: shown as an inspection failure, not a request error.",
    );
    await page.waitForTimeout(5000);
    return;
  }

  await caption(
    page,
    "The verdict is computed by Kotlin verdict code from the tool results, not by the agent's own answer.",
  );
  await glide(page, "verdict", 5000);
  await caption(
    page,
    "Containment report: independent per-dimension findings, each with its evidence basis.",
  );
  await glide(page, "overview", 5500);
  await page.getByTestId("tab-findings").click();
  await page.waitForTimeout(3000);

  if (await page.getByTestId("repair").count()) {
    await page.getByTestId("tab-fix").click();
    await caption(page, "Countermeasure: the original is preserved; the proposal shows every change.");
    await glide(page, "repair", 6000);
    await page.screenshot({ path: `${OUT}/final-02-repair.png` });
    await caption(page, "Re-screening: the corrected question is checked again, independently.");
    await glide(page, "revalidation", 5500);
  }

  await glide(page, "verdict", 1500);
  for (const [name, theme, line] of [
    ["Mad Scientist", "mad", "Mad Scientist: the same inspection, as an experiment. No new request is sent."],
    ["Professional", "pro", "Professional: the same data and verdict, presented as a reviewer's report."],
    [
      "Containment Lab",
      "containment",
      "Three costumes, one application: same state, same API client, same verdict.",
    ],
  ] as const) {
    await caption(page, line);
    await page.getByRole("button", { name }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${OUT}/final-03-${theme}.png` });
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(2500);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
    await page.waitForTimeout(1000);
  }
  await page.evaluate(() => document.getElementById("demo-caption")?.remove());
  await card(
    page,
    "QuestionDoctor",
    "Built with Kiro · Backend: Kotlin on AWS Lambda + AgentCore · Frontend: AWS Amplify Gen 3",
    4000,
  );

  const video = page.video();
  await page.close();
  await video?.saveAs(`${OUT}/final-walkthrough.webm`);
});
