import { expect, test } from "@playwright/test";
import { LEXICON } from "../../src/themes/lexicon";
import {
  deployedSignIn,
  GATE_TITLE,
  loadSample,
  NEXT,
  SIGN_IN_DOOR,
  submitQuestion,
  watchPage,
} from "../support";

/**
 * Real deployed end-to-end tests: the Amplify preview URL and the real QuestionDoctor backend.
 * Config from env only: QD_BASE_URL, QD_DEMO_EMAIL, QD_DEMO_PASSWORD.
 * `@smoke` tests are free (no inspection). The full inspection test runs one real inspection
 * (one agent run on Bedrock) per run.
 */
test.describe("deployed", () => {
  test.beforeAll(() => {
    if (!process.env.QD_BASE_URL) throw new Error("Set QD_BASE_URL to the Amplify preview URL.");
  });

  test("@smoke app loads without JavaScript errors, health is configured", async ({ page, request }) => {
    const w = watchPage(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: GATE_TITLE })).toBeVisible();
    const health = await (await request.get("/api/health")).json();
    expect(health).toMatchObject({ status: "ok", apiConfigured: true, authConfigured: true });
    expect(w.consoleErrors).toEqual([]);
  });

  test("@smoke unauthenticated API calls are refused with 401 and never reach the backend", async ({
    request,
  }) => {
    const post = await request.post("/api/inspections", {
      data: { stem: "x", options: [], format: "SINGLE_ANSWER" },
    });
    expect(post.status()).toBe(401);
    const get = await request.get("/api/inspections/abc");
    expect(get.status()).toBe(401);
  });

  // Sign-up is open since task 1.1 (email verification required). This smoke test only checks that
  // the Gate offers it, as /api/config says; it never submits a sign-up, so it creates no account on
  // the deployed stack (deployed sign-up tests are task 6.4 and need the owner's go-ahead).
  test("@smoke wrong password is refused; demo user signs in; sign-up is offered as configured", async ({
    page,
    request,
  }) => {
    const config = (await (await request.get("/api/config")).json()) as { signUp?: boolean };
    await page.goto("/");
    const createAccount = page.getByRole("radio", { name: "Create an account" });
    if (config.signUp === true) await expect(createAccount).toBeVisible();
    else await expect(createAccount).toHaveCount(0);
    await page.getByLabel("Email").fill(process.env.QD_DEMO_EMAIL ?? "");
    await page.getByLabel("Password").fill("definitely-not-the-password");
    await page.getByRole("button", { name: SIGN_IN_DOOR }).click();
    await expect(page.getByText("That email and password do not match.")).toBeVisible();
    await deployedSignIn(page);
    await expect(page.getByTestId("signed-in-as")).toHaveText(process.env.QD_DEMO_EMAIL!);
  });

  test("@smoke invalid question is rejected in the browser, nothing is sent", async ({ page }) => {
    await page.goto("/");
    await deployedSignIn(page);
    let posted = 0;
    page.on("request", (r) => {
      if (r.url().endsWith("/api/inspections") && r.method() === "POST") posted++;
    });
    await page.getByRole("button", { name: NEXT }).click();
    await expect(page.getByText(LEXICON.containment.errEmptyQuestion)).toBeVisible();
    expect(posted).toBe(0);
  });

  test("@smoke an unknown inspection id is a request error (404), not an inspection failure", async ({
    page,
  }) => {
    await page.goto("/");
    await deployedSignIn(page);
    await page.goto("/?inspection=doesNotExist0000000000000000000x");
    await expect(page.getByTestId("request-error")).toContainText("404", { timeout: 20_000 });
    await expect(page.getByTestId("inspection-failed")).toHaveCount(0);
  });

  test("full inspection: 202, polling, COMPLETED, findings, proposal, revalidation, themes, reload", async ({
    page,
  }) => {
    const w = watchPage(page);
    await page.goto("/");
    await deployedSignIn(page);
    await loadSample(page, "wrong-key");
    const accepted = page.waitForResponse(
      (r) => r.url().endsWith("/api/inspections") && r.request().method() === "POST",
    );
    await submitQuestion(page);
    expect((await accepted).status()).toBe(202);
    await expect(page.getByTestId("inspection-id")).not.toBeEmpty();
    await expect(page.getByTestId("inspection-status")).toHaveText(/ACCEPTED|RUNNING/);

    // Wait for the real run to end (harness limit 240 s). Either terminal state is a valid
    // inspection outcome; the assertions below depend on which one the backend returned.
    await expect(page.getByTestId("inspection-status")).toHaveText(/COMPLETED|FAILED/, {
      timeout: 6 * 60 * 1000,
    });
    const status = await page.getByTestId("inspection-status").textContent();
    if (status === "FAILED") {
      await expect(page.getByTestId("inspection-failed")).toBeVisible();
      await expect(page.getByTestId("verdict")).toHaveCount(0);
      test.info().annotations.push({
        type: "outcome",
        description: "inspection FAILED (shown as inspection failure)",
      });
      return;
    }
    const verdict = await page.getByTestId("verdict-raw").textContent();
    expect(["REPAIRED", "UNRESOLVED", "REVIEW_ONLY"]).toContain(verdict);
    test.info().annotations.push({ type: "verdict", description: verdict ?? "" });
    await expect(page.getByTestId("overview").locator(".res-tile").first()).toBeVisible();
    await page.getByTestId("tab-fix").click();
    if (verdict === "REVIEW_ONLY") await expect(page.getByTestId("no-proposal")).toBeVisible();
    else {
      await expect(page.getByTestId("original-question")).toBeVisible();
      await expect(page.getByTestId("proposed-question")).toBeVisible();
      await expect(page.getByTestId("revalidation")).toBeVisible();
    }

    let apiCalls = 0;
    page.on("request", (r) => {
      if (r.url().includes("/api/")) apiCalls++;
    });
    for (const [name, theme] of [
      ["Mad Scientist", "mad"],
      ["Professional", "pro"],
      ["Containment Lab", "containment"],
    ] as const) {
      await page.getByRole("button", { name }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.getByTestId("verdict-raw")).toHaveText(verdict!);
    }
    expect(apiCalls).toBe(0);

    await page.reload();
    await expect(page.getByTestId("verdict-raw")).toHaveText(verdict!, { timeout: 30_000 });
    expect(w.consoleErrors).toEqual([]);
  });
});
