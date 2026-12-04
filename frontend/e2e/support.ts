import { expect, type Page } from "@playwright/test";
import { LEXICON } from "../src/themes/lexicon";

/** Collects console errors and failed requests so every test can assert a clean page. */
export function watchPage(page: Page) {
  const consoleErrors: string[] = [];
  const failedRequests: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text());
  });
  page.on("pageerror", (e) => consoleErrors.push(e.message));
  page.on("requestfailed", (r) =>
    failedRequests.push(`${r.method()} ${new URL(r.url()).pathname} ${r.failure()?.errorText ?? ""}`),
  );
  return { consoleErrors, failedRequests };
}

/** The Gate's title and its doors (each door is a submit button that also picks the theme). */
export const GATE_TITLE = "Who will examine your question tonight?";
export const DOOR_THEMES = ["Containment Lab", "Mad Scientist", "Professional"] as const;
export type DoorTheme = (typeof DOOR_THEMES)[number];
export const signInDoor = (theme: DoorTheme) => `Sign in: ${theme} theme`;
export const signUpDoor = (theme: DoorTheme) => `Create account: ${theme} theme`;
/** The submit button of the exam screen in Containment Lab (the theme the shared helpers sign in with). */
export const SUBMIT = LEXICON.containment.submit;
/** The door the shared sign-in helpers use: Containment Lab, the theme the existing suites expect. */
export const SIGN_IN_DOOR = signInDoor("Containment Lab");

/**
 * The question field of the exam screen. Its visible label is the theme's lexicon word ("THE
 * QUESTION", "Question", …), so the suites find it by its stable id in every theme.
 */
export const stemField = (page: Page) => page.locator("#field-stem");
/** Local-only sign-in: the local proxy accepts this cookie under QD_LOCAL_TEST_AUTH=1. */
export async function localSignIn(page: Page, email = "tester@local.test", door: string = SIGN_IN_DOOR) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("local-test-only");
  await page.getByRole("button", { name: door }).click();
  await expect(stemField(page)).toBeVisible();
}

/**
 * Local-only stand-in for opening the verification link: marks an account created through the
 * local test auth's sign-up as verified (same storage as `markLocalTestAccountVerified` in
 * src/auth/session.ts, key `qd.testAccounts`).
 */
export async function markLocalAccountVerified(page: Page, email: string) {
  const found = await page.evaluate((address) => {
    const key = "qd.testAccounts";
    const accounts = JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, { verified: boolean }>;
    const account = accounts[address.trim().toLowerCase()];
    if (!account) return false;
    account.verified = true;
    localStorage.setItem(key, JSON.stringify(accounts));
    return true;
  }, email);
  if (!found) throw new Error(`No local test account for ${email}; sign up first.`);
}

/** Real sign-in for the deployed app, credentials from the environment only. */
export async function deployedSignIn(page: Page) {
  const email = process.env.QD_DEMO_EMAIL;
  const password = process.env.QD_DEMO_PASSWORD;
  if (!email || !password) throw new Error("Set QD_DEMO_EMAIL and QD_DEMO_PASSWORD for deployed tests.");
  // A transient backend blip right after a deploy shows "could not be reached"; retry once.
  for (let attempt = 1; ; attempt++) {
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: SIGN_IN_DOOR }).click();
    const signedIn = stemField(page);
    const unreachable = page.getByText("The sign-in service could not be reached.");
    await expect(signedIn.or(unreachable)).toBeVisible({ timeout: 20_000 });
    if (await signedIn.isVisible()) return;
    // Clear the field before any assertion can snapshot the page.
    await page.getByLabel("Password").fill("");
    if (attempt >= 2) throw new Error("Sign-in service unreachable twice.");
    await page.waitForTimeout(5000);
  }
}

/** The step-1 button of the exam screen in Containment Lab (Req 8.1: question first, then answers). */
export const NEXT = LEXICON.containment.next;

/** From step 1: Next to the answers, then the submit button (Containment Lab). */
export async function submitQuestion(page: Page) {
  await page.getByRole("button", { name: NEXT }).click();
  await page.getByRole("button", { name: SUBMIT }).click();
}

export async function loadSample(page: Page, id: "wrong-key" | "overlap") {
  await page.getByLabel("Load an example question").selectOption(id);
}

/** Puts a mock-scenario marker into the stem (mock upstream only). */
export async function markStem(page: Page, marker: string) {
  const stem = stemField(page);
  await stem.fill(`${await stem.inputValue()} ${marker}`);
}
