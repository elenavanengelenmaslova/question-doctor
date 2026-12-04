import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CONFIG_FALLBACK, type AppConfig } from "../src/api/config";
import { App } from "../src/App";
import {
  failure,
  localTestAuth,
  markLocalTestAccountVerified,
  type AuthResult,
  type AuthService,
} from "../src/auth/session";
import { GATE_TEXT as T, LEXICON, signatureRegex, type ThemeId } from "../src/themes/lexicon";
import { fixtures, QUESTION_LABEL, renderWith, scriptedClient, signedInAuth, signedOutAuth } from "./helpers";

/**
 * Task 1.6: the Gate (Req 1, 2.1–2.7, 2.10). Rendered through <App> signed out, as in the real page.
 * The smoke cases (title, fields, door types, empty submit, sign-in theme, check-email) are in
 * gate.smoke.test.tsx.
 */

// Stable, module-level config loaders (the Gate's effect depends on the function identity).
const signUpOn = async (): Promise<AppConfig> => ({ signUp: true, google: false, narrator: false });
const signUpOff = async (): Promise<AppConfig> => ({ signUp: false, google: false, narrator: false });
const neverLoads = () => new Promise<AppConfig>(() => {});

const DOOR_NAMES = ["Containment Lab", "Mad Scientist", "Professional"] as const;
const GOOD_PASSWORD = "twelve-chars-ok";

/** A signed-out service whose calls are counted and whose answers the test scripts. */
function scriptedAuth(answers: {
  signIn?: (email: string, password: string) => Promise<AuthResult>;
  signUp?: () => Promise<AuthResult>;
  resend?: () => Promise<AuthResult>;
}) {
  const base = signedOutAuth();
  const calls = { signIn: 0, signUp: 0, resend: [] as string[] };
  const service: AuthService = {
    ...base,
    signInWithPassword: (e, p) => {
      calls.signIn++;
      return answers.signIn ? answers.signIn(e, p) : base.signInWithPassword(e, p);
    },
    signUpWithPassword: (e, p, c) => {
      calls.signUp++;
      return answers.signUp ? answers.signUp() : base.signUpWithPassword(e, p, c);
    },
    resendVerification: (e, c) => {
      calls.resend.push(e);
      return answers.resend ? answers.resend() : base.resendVerification(e, c);
    },
  };
  return { service, calls };
}

function renderGate(
  auth: AuthService,
  { loadConfig = signUpOn, theme }: { loadConfig?: () => Promise<AppConfig>; theme?: ThemeId } = {},
) {
  const { client, calls } = scriptedClient([fixtures.repaired]);
  const view = renderWith(<App client={client} loadConfig={loadConfig} />, { auth, theme });
  return { ...view, apiCalls: calls };
}

type User = ReturnType<typeof userEvent.setup>;

async function openCreateAccount(user: User) {
  await user.click(await screen.findByRole("radio", { name: "Create an account" }));
}

async function fillSignUp(user: User, email: string, password = GOOD_PASSWORD, confirm = password) {
  await user.type(screen.getByLabelText("Email"), email);
  await user.type(screen.getByLabelText("Password"), password);
  if (confirm) await user.type(screen.getByLabelText("Confirm password"), confirm);
}

async function signInVia(user: User, door: (typeof DOOR_NAMES)[number], email: string, password: string) {
  const emailField = await screen.findByLabelText("Email");
  await user.clear(emailField);
  await user.type(emailField, email);
  await user.type(screen.getByLabelText("Password"), password);
  await user.click(screen.getByRole("button", { name: `Sign in: ${door} theme` }));
}

afterEach(() => {
  vi.useRealTimers();
});

describe("Gate: create-account mode", () => {
  it("renames every door, asks for a confirmation and uses new-password autocomplete", async () => {
    const user = userEvent.setup();
    renderGate(signedOutAuth());
    await openCreateAccount(user);
    for (const name of DOOR_NAMES) {
      expect(screen.getByRole("button", { name: `Create account: ${name} theme` })).toHaveAttribute(
        "type",
        "submit",
      );
      expect(screen.queryByRole("button", { name: `Sign in: ${name} theme` })).not.toBeInTheDocument();
    }
    expect(screen.getByLabelText("Email")).toHaveAttribute("autocomplete", "email");
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "new-password");
    expect(screen.getByLabelText("Confirm password")).toHaveAttribute("autocomplete", "new-password");
    // The rule is said before submit (Req 2.7) and the no-reply note is shown (Req 2.10).
    expect(screen.getByLabelText("Password")).toHaveAccessibleDescription(T.passwordRule);
    expect(screen.getByText(T.emailNote)).toBeVisible();
    expect(screen.getByText(T.howSignUp)).toBeVisible();
  });

  it("switching back to sign-in drops the confirm field and restores the sign-in doors", async () => {
    const user = userEvent.setup();
    renderGate(signedOutAuth());
    await openCreateAccount(user);
    await user.click(screen.getByRole("radio", { name: "Sign in" }));
    expect(screen.queryByLabelText("Confirm password")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "current-password");
    expect(screen.getByRole("button", { name: "Sign in: Containment Lab theme" })).toBeVisible();
  });

  it("is hidden when /api/config says sign-up is off", async () => {
    renderGate(signedOutAuth(), { loadConfig: signUpOff });
    expect(await screen.findByRole("button", { name: "Sign in: Containment Lab theme" })).toBeVisible();
    // Let the config promise settle before asserting the absence.
    await act(async () => {});
    expect(screen.queryByRole("radio", { name: "Create an account" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Confirm password")).not.toBeInTheDocument();
  });

  it("is hidden while the config is still loading (no flash of a button that may vanish)", async () => {
    renderGate(signedOutAuth(), { loadConfig: neverLoads });
    expect(await screen.findByRole("button", { name: "Sign in: Containment Lab theme" })).toBeVisible();
    expect(screen.queryByRole("radio", { name: "Create an account" })).not.toBeInTheDocument();
  });

  it("shows the backend's 'sign-up closed' reason if sign-up is still called", async () => {
    const { service, calls } = scriptedAuth({ signUp: async () => failure("signUpClosed") });
    const user = userEvent.setup();
    renderGate(service);
    await openCreateAccount(user);
    await fillSignUp(user, "new@example.test");
    await user.click(screen.getByRole("button", { name: "Create account: Containment Lab theme" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Sign-up is closed on this deployment.");
    expect(calls.signUp).toBe(1);
    expect(screen.queryByRole("heading", { name: T.checkTitle })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveValue("new@example.test");
  });

  it("puts the backend's 'password too short' on the password field and focuses it", async () => {
    const { service } = scriptedAuth({ signUp: async () => failure("passwordTooShort") });
    const user = userEvent.setup();
    renderGate(service);
    await openCreateAccount(user);
    await fillSignUp(user, "new@example.test");
    await user.click(screen.getByRole("button", { name: "Create account: Mad Scientist theme" }));
    const password = screen.getByLabelText("Password");
    await waitFor(() => expect(password).toHaveAttribute("aria-invalid", "true"));
    expect(password).toHaveAccessibleDescription(`${T.passwordRule} ${T.errPasswordShort}`);
    expect(password).toHaveFocus();
    expect(password).toHaveValue("");
  });

  it("a confirmation mismatch is a field error on 'Confirm password' and calls no backend", async () => {
    const { service, calls } = scriptedAuth({});
    const user = userEvent.setup();
    renderGate(service);
    await openCreateAccount(user);
    await fillSignUp(user, "new@example.test", GOOD_PASSWORD, GOOD_PASSWORD + "x");
    await user.click(screen.getByRole("button", { name: "Create account: Professional theme" }));
    const confirm = screen.getByLabelText("Confirm password");
    expect(confirm).toHaveAttribute("aria-invalid", "true");
    expect(confirm).toHaveAccessibleDescription(T.errConfirmMismatch);
    expect(confirm).toHaveFocus();
    expect(screen.getByRole("alert")).toHaveTextContent(T.errSummary);
    expect(calls.signUp).toBe(0);
  });

  it("links every field error to its input with aria-describedby", async () => {
    const user = userEvent.setup();
    renderGate(signedOutAuth());
    await openCreateAccount(user);
    await fillSignUp(user, "not-an-email", "short", "other");
    await user.click(screen.getByRole("button", { name: "Create account: Containment Lab theme" }));
    const email = screen.getByLabelText("Email");
    const password = screen.getByLabelText("Password");
    expect(email).toHaveAccessibleDescription(T.errEmailShape);
    expect(password).toHaveAccessibleDescription(`${T.passwordRule} ${T.errPasswordShort}`);
    expect(screen.getByLabelText("Confirm password")).toHaveAccessibleDescription(T.errConfirmMismatch);
    for (const id of (password.getAttribute("aria-describedby") ?? "").split(" "))
      expect(document.getElementById(id)).not.toBeNull();
    expect(email).toHaveFocus(); // the first field with an error
  });

  it("gives the same 'Check your email' for an existing address as for a new one", async () => {
    const user = userEvent.setup();
    renderGate(localTestAuth);
    await openCreateAccount(user);
    await fillSignUp(user, "twice@example.test");
    await user.click(screen.getByRole("button", { name: "Create account: Containment Lab theme" }));
    const first = (await screen.findByTestId("gate-check-email")).textContent;

    await user.click(screen.getByRole("button", { name: T.backToSignIn }));
    await openCreateAccount(user);
    await user.clear(screen.getByLabelText("Email"));
    await fillSignUp(user, "twice@example.test", "another-password-12");
    await user.click(screen.getByRole("button", { name: "Create account: Mad Scientist theme" }));
    const second = (await screen.findByTestId("gate-check-email")).textContent;
    expect(second).toBe(first);
    expect(second).toContain("twice@example.test");
  });

  it("'Back to sign in' returns to the sign-in mode with the email filled in", async () => {
    const user = userEvent.setup();
    renderGate(signedOutAuth());
    await openCreateAccount(user);
    await fillSignUp(user, "back@example.test");
    await user.click(screen.getByRole("button", { name: "Create account: Containment Lab theme" }));
    await user.click(await screen.findByRole("button", { name: T.backToSignIn }));
    expect(screen.getByLabelText("Email")).toHaveValue("back@example.test");
    expect(screen.getByLabelText("Password")).toHaveValue("");
    expect(screen.getByRole("radio", { name: "Sign in" })).toBeChecked();
    expect(screen.queryByLabelText("Confirm password")).not.toBeInTheDocument();
  });

  it("the chosen door is remembered at sign-up, before any session exists", async () => {
    const user = userEvent.setup();
    renderGate(signedOutAuth());
    await openCreateAccount(user);
    await fillSignUp(user, "door@example.test");
    await user.click(screen.getByRole("button", { name: "Create account: Mad Scientist theme" }));
    await screen.findByTestId("gate-check-email");
    expect(window.localStorage.getItem("qd.theme")).toBe("mad");
    expect(window.localStorage.getItem("qd.pendingEmail")).toBe("door@example.test");
  });
});

describe("Gate: resend with a 60 s wait", () => {
  it("an unverified sign-in is refused with a waiting resend; after 60 s it resends", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { service, calls } = scriptedAuth({ signIn: async () => failure("notVerified") });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderGate(service);
    await signInVia(user, "Containment Lab", "pending@example.test", GOOD_PASSWORD);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your email is not verified yet. We sent the link again.",
    );
    expect(screen.queryByLabelText(QUESTION_LABEL)).not.toBeInTheDocument();
    const resend = screen.getByTestId("gate-resend");
    expect(resend).toHaveAttribute("aria-disabled", "true");
    expect(resend).toHaveTextContent("Resend the link (60 s)");

    await user.click(resend); // waiting: nothing is sent
    expect(calls.resend).toEqual([]);

    act(() => vi.advanceTimersByTime(30_000));
    expect(resend).toHaveTextContent("Resend the link (30 s)");
    act(() => vi.advanceTimersByTime(30_000));
    expect(resend).toHaveTextContent(/^Resend the link$/);
    expect(resend).toHaveAttribute("aria-disabled", "false");

    await user.click(resend);
    expect(calls.resend).toEqual(["pending@example.test"]);
    expect(await screen.findByText(T.resent)).toBeVisible();
    expect(resend).toHaveAttribute("aria-disabled", "true"); // and it waits again
    expect(screen.getByLabelText("Email")).toHaveValue("pending@example.test");
  });

  it("the check-email resend also waits 60 s, then sends to the address signed up with", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { service, calls } = scriptedAuth({});
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderGate(service);
    await openCreateAccount(user);
    await fillSignUp(user, "  wait@example.test ");
    await user.click(screen.getByRole("button", { name: "Create account: Containment Lab theme" }));
    const resend = await screen.findByTestId("gate-resend");
    act(() => vi.advanceTimersByTime(60_000));
    await user.click(resend);
    expect(calls.resend).toEqual(["wait@example.test"]);
    expect(await screen.findByText(T.resent)).toBeVisible();
  });

  it("a rate-limited resend says so and waits again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { service } = scriptedAuth({ resend: async () => failure("rateLimited") });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderGate(service);
    await openCreateAccount(user);
    await fillSignUp(user, "limit@example.test");
    await user.click(screen.getByRole("button", { name: "Create account: Containment Lab theme" }));
    const resend = await screen.findByTestId("gate-resend");
    act(() => vi.advanceTimersByTime(60_000));
    await user.click(resend);
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many tries. Wait a minute.");
    expect(resend).toHaveTextContent("Resend the link (60 s)");
  });
});

describe("Gate: sign-in", () => {
  it.each([
    ["unreachable", "The sign-in service could not be reached."],
    ["rateLimited", "Too many tries. Wait a minute."],
  ] as const)("shows the %s reason, keeps the email and clears the password", async (kind, text) => {
    const { service } = scriptedAuth({ signIn: async () => failure(kind) });
    const user = userEvent.setup();
    renderGate(service);
    await signInVia(user, "Mad Scientist", "keep@example.test", "some-password");
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
    expect(screen.getByLabelText("Email")).toHaveValue("keep@example.test");
    expect(screen.getByLabelText("Password")).toHaveValue("");
    expect(screen.queryByTestId("gate-resend")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(QUESTION_LABEL)).not.toBeInTheDocument();
  });

  it("does not submit twice while a sign-in is in flight", async () => {
    let settle: (r: AuthResult) => void = () => {};
    const { service, calls } = scriptedAuth({
      signIn: () => new Promise<AuthResult>((resolve) => (settle = resolve)),
    });
    const user = userEvent.setup();
    renderGate(service);
    await signInVia(user, "Containment Lab", "busy@example.test", "pw");
    const door = screen.getByRole("button", { name: "Sign in: Containment Lab theme" });
    expect(door).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText(T.busy)).toBeVisible();
    await user.click(door);
    await user.click(screen.getByRole("button", { name: "Sign in: Professional theme" }));
    await user.keyboard("{Enter}");
    expect(calls.signIn).toBe(1);
    await act(async () => settle(failure("wrongCredentials")));
    expect(await screen.findByRole("alert")).toHaveTextContent("That email and password do not match.");
    expect(door).toHaveAttribute("aria-disabled", "false");
  });

  it("Enter in a field uses the first door, Containment Lab", async () => {
    const user = userEvent.setup();
    renderGate(signedOutAuth(), { theme: "pro" });
    await user.type(await screen.findByLabelText("Email"), "enter@example.test");
    await user.type(screen.getByLabelText("Password"), "right{Enter}");
    await waitFor(() => expect(screen.getByLabelText(QUESTION_LABEL)).toBeInTheDocument());
    expect(window.localStorage.getItem("qd.theme")).toBe("containment");
    expect(document.documentElement.dataset.theme).toBe("containment");
  });

  it("the Mad Scientist door stores qd.theme=mad and applies that theme", async () => {
    const user = userEvent.setup();
    renderGate(signedOutAuth());
    await signInVia(user, "Mad Scientist", "mad@example.test", "right");
    await waitFor(() => expect(screen.getByLabelText(QUESTION_LABEL)).toBeInTheDocument());
    expect(window.localStorage.getItem("qd.theme")).toBe("mad");
    expect(document.documentElement.dataset.theme).toBe("mad");
  });

  it("a failed door click does not change the theme or remember the door", async () => {
    const user = userEvent.setup();
    renderGate(signedOutAuth(), { theme: "containment" });
    await signInVia(user, "Mad Scientist", "x@example.test", "wrong");
    await screen.findByRole("alert");
    expect(window.localStorage.getItem("qd.theme")).toBeNull();
    expect(document.documentElement.dataset.theme).toBe("containment");
  });

  it("a local test account must be verified before it can sign in", async () => {
    const user = userEvent.setup();
    renderGate(localTestAuth);
    await openCreateAccount(user);
    await fillSignUp(user, "fresh@example.test");
    await user.click(screen.getByRole("button", { name: "Create account: Containment Lab theme" }));
    await user.click(await screen.findByRole("button", { name: T.backToSignIn }));

    await user.type(screen.getByLabelText("Password"), GOOD_PASSWORD);
    await user.click(screen.getByRole("button", { name: "Sign in: Containment Lab theme" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Your email is not verified yet.");
    expect(screen.queryByLabelText(QUESTION_LABEL)).not.toBeInTheDocument();

    expect(markLocalTestAccountVerified("fresh@example.test")).toBe(true);
    await user.type(screen.getByLabelText("Password"), GOOD_PASSWORD);
    await user.click(screen.getByRole("button", { name: "Sign in: Containment Lab theme" }));
    await waitFor(() => expect(screen.getByLabelText(QUESTION_LABEL)).toBeInTheDocument());
  });
});

describe("Gate: verified return (?verified=1)", () => {
  it("pre-fills the signed-up email, says the email is confirmed, and drops only that parameter", async () => {
    window.localStorage.setItem("qd.pendingEmail", "back@example.test");
    window.history.replaceState(null, "", "/?ref=mail&verified=1#top");
    renderGate(signedOutAuth());
    expect(await screen.findByRole("status")).toHaveTextContent(T.verifiedReturn);
    expect(screen.getByLabelText("Email")).toHaveValue("back@example.test");
    expect(screen.getByLabelText("Password")).toHaveValue("");
    await waitFor(() => expect(window.location.search).toBe("?ref=mail"));
    expect(window.location.hash).toBe("#top");
  });

  it("opens the exam screen when a session already exists", async () => {
    window.history.replaceState(null, "", "/?verified=1");
    renderGate(signedInAuth);
    await waitFor(() => expect(screen.getByLabelText(QUESTION_LABEL)).toBeInTheDocument());
    expect(screen.queryByRole("heading", { name: T.title })).not.toBeInTheDocument();
    expect(window.location.search).toBe("");
  });
});

describe("Gate: Google sign-in (Req 3)", () => {
  const googleOn = async (): Promise<AppConfig> => ({ signUp: true, google: true, narrator: false });
  const configFails = async (): Promise<AppConfig> => CONFIG_FALLBACK;
  const GOOGLE = { name: T.google };

  /** A signed-out service whose Google answer the test scripts; calls are counted. */
  function googleAuth(answer: () => Promise<AuthResult>) {
    const calls: string[] = [];
    const service: AuthService = {
      ...signedOutAuth(),
      signInWithGoogle: (callbackURL) => {
        calls.push(callbackURL);
        return answer();
      },
    };
    return { service, calls };
  }

  it.each([
    ["the flag is off", signUpOn],
    ["the config failed (fail-closed fallback)", configFails],
  ])("is hidden when %s", async (_name, loadConfig) => {
    renderGate(signedOutAuth(), { loadConfig });
    expect(await screen.findByRole("button", { name: "Sign in: Containment Lab theme" })).toBeVisible();
    await act(async () => {});
    expect(screen.queryByRole("button", GOOGLE)).not.toBeInTheDocument();
  });

  it("is hidden while the config is still loading", async () => {
    renderGate(signedOutAuth(), { loadConfig: neverLoads });
    expect(await screen.findByRole("button", { name: "Sign in: Containment Lab theme" })).toBeVisible();
    expect(screen.queryByRole("button", GOOGLE)).not.toBeInTheDocument();
  });

  it("is shown when the flag is on, in both modes, as a plain (non-submit) button", async () => {
    const user = userEvent.setup();
    renderGate(signedOutAuth(), { loadConfig: googleOn });
    const button = await screen.findByRole("button", GOOGLE);
    expect(button).toHaveAttribute("type", "button");
    expect(button).toHaveAttribute("aria-disabled", "false");
    await openCreateAccount(user);
    expect(screen.getByRole("button", GOOGLE)).toBeVisible();
  });

  it("starts Google sign-in with the app's root as the callback, and needs no email or password", async () => {
    const { service, calls } = googleAuth(() => new Promise<AuthResult>(() => {})); // the page is leaving
    const user = userEvent.setup();
    renderGate(service, { loadConfig: googleOn });
    await user.click(await screen.findByRole("button", GOOGLE));
    expect(calls).toEqual([`${window.location.origin}/`]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument(); // no empty-field errors
    expect(screen.getByText(T.busy)).toBeVisible();
    expect(screen.getByRole("button", GOOGLE)).toHaveAttribute("aria-disabled", "true");
    await user.click(screen.getByRole("button", GOOGLE));
    expect(calls).toHaveLength(1); // no second redirect while one is in flight
  });

  it.each([
    ["googleNotConfigured", "Google sign-in is not configured on this deployment yet."],
    ["unreachable", "The sign-in service could not be reached."],
    ["unknown", "That did not work. Please try again."],
  ] as const)("a %s failure says so in plain words and the button works again", async (kind, text) => {
    const { service, calls } = googleAuth(async () => failure(kind));
    const user = userEvent.setup();
    renderGate(service, { loadConfig: googleOn });
    await user.type(await screen.findByLabelText("Email"), "keep@example.test");
    await user.click(screen.getByRole("button", GOOGLE));
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
    expect(screen.getByLabelText("Email")).toHaveValue("keep@example.test");
    expect(screen.queryByLabelText(QUESTION_LABEL)).not.toBeInTheDocument();
    expect(screen.getByRole("button", GOOGLE)).toHaveAttribute("aria-disabled", "false");
    await user.click(screen.getByRole("button", GOOGLE));
    expect(calls).toHaveLength(2);
  });
});

describe("Gate: wording", () => {
  const otherNames = new RegExp(
    (Object.keys(LEXICON) as ThemeId[]).map((t) => LEXICON[t].themeName).join("|"),
    "gi",
  );

  /** Everything a user can read or hear on the Gate: visible text plus accessible names. */
  function gateWords(): string {
    const labels = Array.from(document.querySelectorAll("[aria-label]"), (e) => e.getAttribute("aria-label"));
    return [document.body.textContent ?? "", ...labels].join(" ").replace(otherNames, "");
  }

  it("whatever theme was used last, the Gate reads the same and uses no theme's signature words", async () => {
    const seen: string[] = [];
    for (const theme of ["containment", "mad", "pro"] as const) {
      const user = userEvent.setup();
      const { unmount } = renderGate(signedOutAuth(), { theme });
      await screen.findByRole("radio", { name: "Create an account" });
      const signIn = gateWords();
      await openCreateAccount(user);
      const signUp = gateWords();
      for (const t of Object.keys(LEXICON) as ThemeId[]) {
        const re = signatureRegex(LEXICON[t].signature);
        if (!re) continue;
        expect({ theme, mode: "signIn", word: signIn.match(re)?.[0] ?? null }).toEqual({
          theme,
          mode: "signIn",
          word: null,
        });
        expect({ theme, mode: "signUp", word: signUp.match(re)?.[0] ?? null }).toEqual({
          theme,
          mode: "signUp",
          word: null,
        });
      }
      expect(signIn).toContain(T.title);
      seen.push(signIn + "\n" + signUp);
      unmount();
    }
    expect(new Set(seen).size).toBe(1);
  });
});
