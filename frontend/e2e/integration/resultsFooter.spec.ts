import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import type { InspectionStatusResponse } from "../../src/domain/types";
import { correctedQuestionText } from "../../src/results/copyText";
import { LEXICON } from "../../src/themes/lexicon";
import { loadSample, localSignIn, NEXT, stemField, SUBMIT, submitQuestion, watchPage } from "../support";

/**
 * Task 4.4 (Req 9.4) in the built SPA behind the real proxy (mock upstream, whose REPAIRED body is
 * the stored tests/fixtures/repaired.json): "Copy corrected question" puts the complete proposal on
 * the real clipboard, and "next question" clears the question but keeps the exam session all the
 * way into the next request body.
 */
const L = LEXICON.containment;
const here = dirname(fileURLToPath(import.meta.url));
const repaired = JSON.parse(
  readFileSync(join(here, "../../tests/fixtures/repaired.json"), "utf8"),
) as InspectionStatusResponse;
const proposal = (
  repaired.report as unknown as { proposal: { question: Parameters<typeof correctedQuestionText>[0] } }
).proposal.question;

test.describe("integration: results footer", () => {
  test("copy puts the complete corrected question on the clipboard; next question keeps the session", async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000); // two inspections against the mock upstream
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const w = watchPage(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    await localSignIn(page);

    // the exam session, set once
    await page.getByLabel(L.examLabel, { exact: true }).selectOption("SAA-C03");
    await page.locator(".session-more > summary").click();
    await page.locator("#field-session-styleGuidelines").fill("Scenario-based, four options.");
    const session = {
      examName: "AWS Certified Solutions Architect – Associate",
      examCode: "SAA-C03",
      targetDifficulty: "ASSOCIATE",
      styleGuidelines: "Scenario-based, four options.",
    };

    await loadSample(page, "wrong-key");
    const first = page.waitForRequest((r) => r.url().endsWith("/api/inspections") && r.method() === "POST");
    await submitQuestion(page);
    expect((await first).postDataJSON().examContext).toMatchObject(session);
    await expect(page.getByTestId("verdict-raw")).toHaveText("REPAIRED", { timeout: 20_000 });

    // copy, then read the real clipboard back
    await page.getByTestId("copy-fix").click();
    await expect(page.getByTestId("copy-live")).toHaveText(L.copied);
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toBe(
      correctedQuestionText(proposal, { correct: L.copyCorrectMark, explanation: L.copyExplanation }),
    );
    expect(copied).not.toContain(repaired.report!.original.stem);

    // next question: empty step 1, focus in the question field, the session still there
    await page.getByTestId("next-question").click();
    await expect(page.getByTestId("results")).toHaveCount(0);
    await expect(stemField(page)).toHaveValue("");
    await expect(stemField(page)).toBeFocused();
    await expect(page.getByLabel(L.examLabel, { exact: true })).toHaveValue("SAA-C03");
    await expect(page.locator("#field-session-styleGuidelines")).toHaveValue(session.styleGuidelines);
    expect(new URL(page.url()).searchParams.get("inspection")).toBeNull();

    // the next question is sent with the same exam session
    await loadSample(page, "overlap");
    const second = page.waitForRequest((r) => r.url().endsWith("/api/inspections") && r.method() === "POST");
    await page.getByRole("button", { name: NEXT }).click();
    await page.getByRole("button", { name: SUBMIT }).click();
    expect((await second).postDataJSON().examContext).toMatchObject(session);
    await expect(page.getByTestId("verdict-raw")).toHaveText("REPAIRED", { timeout: 20_000 });

    expect(w.consoleErrors).toEqual([]);
    expect(w.failedRequests).toEqual([]);
  });
});
