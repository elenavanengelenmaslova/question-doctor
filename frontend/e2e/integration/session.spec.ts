import { expect, test } from "@playwright/test";
import {
  GATE_TITLE,
  loadSample,
  localSignIn,
  SIGN_IN_DOOR,
  stemField,
  submitQuestion,
  watchPage,
} from "../support";

/**
 * Browser integration for Req 4 (task 1.8): the top bar's user and sign out, and a session that
 * ends while the user is typing. Built SPA + real local proxy + mock upstream; the session ending
 * is simulated by deleting the local test-auth cookie, so the proxy answers its real 401.
 */
const EXPIRED = "Your session has ended. Sign in again; your unsent question is kept in this browser.";
const EMAIL = "tester@local.test";

async function signInAgain(page: import("@playwright/test").Page) {
  await page.getByLabel("Password").fill("local-test-only");
  await page.getByRole("button", { name: SIGN_IN_DOOR }).click();
  await expect(stemField(page)).toBeVisible();
}

test.describe("integration: session (Req 4)", () => {
  test("a 401 returns to the Gate; the draft survives a reload and comes back after sign-in", async ({
    page,
    context,
  }) => {
    const w = watchPage(page);
    await page.goto("/");
    await localSignIn(page, EMAIL);
    await expect(page.getByTestId("signed-in-as")).toHaveText(EMAIL);
    await loadSample(page, "wrong-key");
    const stem = stemField(page);
    await stem.fill(`${await stem.inputValue()} (typed before the session ended)`);
    const typed = await stem.inputValue();

    // The session ends on the server side: the browser still shows the exam screen.
    await context.clearCookies({ name: "qd-test-user" });
    const refused = page.waitForResponse((r) => r.url().endsWith("/api/inspections") && r.status() === 401);
    await submitQuestion(page);
    await refused;

    await expect(page.getByRole("heading", { name: GATE_TITLE })).toBeVisible();
    await expect(page.getByText(EXPIRED)).toBeVisible();
    await expect(page.getByLabel("Email")).toHaveValue(EMAIL);

    // Even a reload in between keeps the draft in this browser.
    await page.reload();
    await expect(page.getByRole("heading", { name: GATE_TITLE })).toBeVisible();
    await page.getByLabel("Email").fill(EMAIL);
    await signInAgain(page);
    await expect(stemField(page)).toHaveValue(typed);
    // The only console error is the browser's own report of the refused request.
    expect(w.consoleErrors.filter((e) => !/401/.test(e))).toEqual([]);
  });

  test("sign out returns to the Gate and leaves no draft in the browser", async ({ page }) => {
    await page.goto("/");
    await localSignIn(page, EMAIL);
    await loadSample(page, "wrong-key");
    await expect.poll(() => page.evaluate(() => localStorage.getItem("qd.draft"))).not.toBeNull();

    await page.getByRole("button", { name: "sign out" }).click();
    await expect(page.getByRole("heading", { name: GATE_TITLE })).toBeVisible();
    await expect(page.getByText(EXPIRED)).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("qd.draft"))).toBeNull();
    expect((await page.context().cookies()).some((c) => c.name === "qd-test-user")).toBe(false);

    await page.getByLabel("Email").fill(EMAIL);
    await signInAgain(page);
    await expect(stemField(page)).toHaveValue("");
  });
});
