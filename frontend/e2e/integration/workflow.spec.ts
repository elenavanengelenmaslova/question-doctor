import { expect, test } from "@playwright/test";
import { LEXICON } from "../../src/themes/lexicon";
import {
  GATE_TITLE,
  loadSample,
  localSignIn,
  markStem,
  NEXT,
  SUBMIT,
  submitQuestion,
  watchPage,
} from "../support";

/**
 * A results tab's accessible name: the lexicon words (after any decorative glyph from the theme's
 * CSS), then the tab's count when it has one.
 */
const tabName = (words: string) =>
  new RegExp(`^\\W*${words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s+\\d+)?$`);

/**
 * Browser integration: the built SPA and the real proxy (server/app.ts) in front of the mock
 * upstream, which speaks the inspection API contract. Verifies the UI handles that contract.
 */
test.describe("integration: inspection workflow against the API contract", () => {
  test("loads without JavaScript errors and asks to sign in", async ({ page }) => {
    const w = watchPage(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: GATE_TITLE })).toBeVisible();
    expect(w.consoleErrors).toEqual([]);
  });

  test("the proxy refuses an unauthenticated API call with 401", async ({ request }) => {
    const r = await request.post("/api/inspections", { data: { stem: "x" } });
    expect(r.status()).toBe(401);
    expect(await r.json()).toEqual({ error: "Please sign in to run an inspection." });
  });

  test("valid submission: 202, polling, COMPLETED with verdict, findings, proposal and revalidation", async ({
    page,
  }) => {
    const w = watchPage(page);
    await page.goto("/");
    await localSignIn(page);
    await loadSample(page, "wrong-key");
    const accepted = page.waitForResponse(
      (r) => r.url().endsWith("/api/inspections") && r.request().method() === "POST",
    );
    await submitQuestion(page);
    expect((await accepted).status()).toBe(202);
    await expect(page.getByTestId("inspection-id")).toHaveText(/mock/);
    await expect(page.getByTestId("inspection-status")).toHaveText(/ACCEPTED|RUNNING|COMPLETED/);
    await expect(page.getByTestId("verdict-raw")).toHaveText("REPAIRED", { timeout: 20_000 });
    await expect(page.getByTestId("overview").locator(".res-tile")).toHaveCount(5);
    await page.getByTestId("tab-fix").click();
    await expect(page.getByTestId("original-question")).toBeVisible();
    await expect(page.getByTestId("proposed-question")).toBeVisible();
    await expect(page.getByTestId("change-list")).toBeVisible();
    await expect(page.getByTestId("revalidation")).toContainText("VALID");
    expect(w.consoleErrors).toEqual([]);
    expect(w.failedRequests).toEqual([]);
  });

  test("invalid question is rejected in the browser and nothing is sent", async ({ page }) => {
    await page.goto("/");
    await localSignIn(page);
    let posted = 0;
    page.on("request", (r) => {
      if (r.url().endsWith("/api/inspections") && r.method() === "POST") posted++;
    });
    await page.getByRole("button", { name: NEXT }).click();
    await expect(page.getByText(LEXICON.containment.errEmptyQuestion)).toBeVisible();
    await expect(page.getByRole("button", { name: SUBMIT })).toHaveCount(0);
    expect(posted).toBe(0);
  });

  test("a backend 400 is shown as a request error with the backend's message", async ({ page }) => {
    await page.goto("/");
    await localSignIn(page);
    await loadSample(page, "wrong-key");
    await markStem(page, "[mock:reject]");
    await submitQuestion(page);
    await expect(page.getByText("SINGLE_ANSWER questions require exactly one correct option.")).toBeVisible();
    await expect(page.getByText("HTTP 400")).toBeVisible();
    await expect(page.getByTestId("inspection-failed")).toHaveCount(0);
  });

  test("an inspection that FAILED arrives as HTTP 200 and is shown as an inspection failure", async ({
    page,
  }) => {
    await page.goto("/");
    await localSignIn(page);
    await loadSample(page, "wrong-key");
    await markStem(page, "[mock:failed]");
    const lastStatus = page.waitForResponse(
      async (r) => r.url().includes("/api/inspections/") && (await r.text()).includes('"FAILED"'),
    );
    await submitQuestion(page);
    expect((await lastStatus).status()).toBe(200);
    await expect(page.getByTestId("inspection-failed")).toContainText("TIMEOUT");
    await expect(page.getByTestId("request-error")).toHaveCount(0);
    await expect(page.getByTestId("verdict")).toHaveCount(0);
  });

  test("UNRESOLVED shows the proposal's structural violations", async ({ page }) => {
    await page.goto("/");
    await localSignIn(page);
    await loadSample(page, "wrong-key");
    await markStem(page, "[mock:unresolved]");
    await submitQuestion(page);
    await expect(page.getByTestId("verdict-raw")).toHaveText("UNRESOLVED", { timeout: 20_000 });
    await page.getByTestId("tab-fix").click();
    await expect(page.getByTestId("structural-violations")).toContainText("MULTIPLE_CHOICE_NOT_ONE_CORRECT");
  });

  test("theme switching keeps the same inspection and makes no API call", async ({ page }) => {
    await page.goto("/");
    await localSignIn(page);
    await loadSample(page, "wrong-key");
    await submitQuestion(page);
    await expect(page.getByTestId("verdict-raw")).toHaveText("REPAIRED", { timeout: 20_000 });
    const id = await page.getByTestId("inspection-id").textContent();
    let apiCalls = 0;
    page.on("request", (r) => {
      if (r.url().includes("/api/")) apiCalls++;
    });
    for (const [button, theme, words] of [
      ["Mad Scientist", "mad", LEXICON.mad.tabFindings],
      ["Professional", "pro", LEXICON.pro.tabFindings],
      ["Containment Lab", "containment", LEXICON.containment.tabFindings],
    ] as const) {
      await page.getByRole("button", { name: button }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.getByRole("tab", { name: tabName(words) })).toBeVisible();
      await expect(page.getByTestId("verdict-raw")).toHaveText("REPAIRED");
      await expect(page.getByTestId("inspection-id")).toHaveText(id!);
    }
    expect(apiCalls).toBe(0);
  });

  test("reload restores the inspection from the URL", async ({ page }) => {
    await page.goto("/");
    await localSignIn(page);
    await loadSample(page, "wrong-key");
    await submitQuestion(page);
    await expect(page.getByTestId("verdict-raw")).toHaveText("REPAIRED", { timeout: 20_000 });
    expect(page.url()).toContain("inspection=");
    await page.reload();
    await expect(page.getByTestId("verdict-raw")).toHaveText("REPAIRED", { timeout: 20_000 });
  });

  test("an unknown inspection id is a request error (404), not an inspection failure", async ({ page }) => {
    await page.goto("/");
    await localSignIn(page);
    await page.goto("/?inspection=doesNotExist000");
    await expect(page.getByTestId("request-error")).toContainText("404");
    await expect(page.getByTestId("inspection-failed")).toHaveCount(0);
  });
});
