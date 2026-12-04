import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { RequestError, type InspectionClient } from "../src/api/client";
import { App } from "../src/App";
import { failure, type AuthService } from "../src/auth/session";
import type { InspectionStatusResponse } from "../src/domain/types";
import { DRAFT_STORAGE_KEY } from "../src/entry/draftStore";
import { GATE_TEXT, LEXICON } from "../src/themes/lexicon";
import { fixtures, QUESTION_LABEL, renderWith } from "./helpers";

/**
 * Req 4: the top bar's user and sign out, and a 401 from the proxy while signed in (the session
 * ended): back to the Gate, polling stopped, the draft kept and restored after signing in again.
 */
const LONG_EMAIL = "a.very.long.address.for.the.top.bar@questiondoctor.example";
const PROXY_401 = "Please sign in to run an inspection.";
const noSignUpConfig = async () => ({ signUp: false, google: false, narrator: false });
const unauthorized = () => new RequestError("unauthorized", 401, PROXY_401);

/** A signed-in user whose session can end; sign-in accepts the password "right". */
function sessionAuth(email = LONG_EMAIL) {
  let current: string | null = email;
  const calls = { signOut: 0, signIn: 0 };
  const service: AuthService = {
    backendAvailable: true,
    current: async () => (current ? { id: `id-${current}`, email: current } : null),
    signInWithPassword: async (e, password) => {
      calls.signIn++;
      if (password !== "right") return failure("wrongCredentials");
      current = e;
      return { ok: true };
    },
    signUpWithPassword: async () => ({ ok: true }),
    resendVerification: async () => ({ ok: true }),
    signInWithGoogle: async () => failure("googleNotConfigured"),
    signOut: async () => {
      calls.signOut++;
      current = null;
    },
  };
  /** The session ends on the server side only; the browser does not know yet. */
  return { service, calls };
}

/** start() answers 202 or 401; get() walks the script (last entry repeats). */
function client(script: (InspectionStatusResponse | 401)[], { start401 = false } = {}) {
  const calls = { start: 0, get: 0 };
  let startRefused = start401;
  const c: InspectionClient = {
    start: async () => {
      calls.start++;
      if (startRefused) {
        startRefused = false;
        throw unauthorized();
      }
      return { inspectionId: fixtures.repaired.inspectionId, status: "ACCEPTED" };
    },
    get: async () => {
      const r = script[Math.min(calls.get, script.length - 1)]!;
      calls.get++;
      if (r === 401) throw unauthorized();
      return r;
    },
  };
  return { client: c, calls };
}

const running: InspectionStatusResponse = { inspectionId: fixtures.repaired.inspectionId, status: "RUNNING" };

/** Loads a sample, types into the stem and goes to step 2, where the submit button is. */
async function typeDraft(user: ReturnType<typeof userEvent.setup>, extra = " (draft kept)") {
  await user.selectOptions(await screen.findByLabelText("Load an example question"), "wrong-key");
  await user.type(screen.getByLabelText(QUESTION_LABEL), extra);
  await user.click(screen.getByRole("button", { name: LEXICON.containment.next }));
  return (screen.getByLabelText(QUESTION_LABEL) as HTMLTextAreaElement).value;
}

async function signInAgain(user: ReturnType<typeof userEvent.setup>, email?: string) {
  if (email !== undefined) {
    await user.clear(screen.getByLabelText("Email"));
    await user.type(screen.getByLabelText("Email"), email);
  }
  await user.type(screen.getByLabelText("Password"), "right");
  await user.click(screen.getByRole("button", { name: "Sign in: Containment Lab theme" }));
}

describe("top bar (Req 4.1)", () => {
  it("shows the full address (cut only visually) and a sign-out button from the lexicon", async () => {
    const { service } = sessionAuth();
    renderWith(<App client={client([running]).client} loadConfig={noSignUpConfig} />, { auth: service });
    const who = await screen.findByTestId("signed-in-as");
    expect(who).toHaveTextContent(LONG_EMAIL);
    expect(who).toHaveAttribute("title", LONG_EMAIL);
    expect(who).toHaveClass("who-email");
    expect(screen.getByText("Signed in as")).toHaveClass("sr-only");
    expect(screen.getByRole("button", { name: "sign out" })).toBeInTheDocument();
  });

  it("Professional says Sign out in plain words", async () => {
    const { service } = sessionAuth();
    renderWith(<App client={client([running]).client} loadConfig={noSignUpConfig} />, {
      auth: service,
      theme: "pro",
    });
    expect(await screen.findByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });

  it("sign out ends the session, returns to the Gate and leaves no draft behind", async () => {
    const { service, calls } = sessionAuth();
    const user = userEvent.setup();
    renderWith(<App client={client([running]).client} loadConfig={noSignUpConfig} />, { auth: service });
    await typeDraft(user);
    await waitFor(() => expect(window.localStorage.getItem(DRAFT_STORAGE_KEY)).not.toBeNull());

    await user.click(screen.getByRole("button", { name: "sign out" }));
    expect(await screen.findByRole("heading", { name: GATE_TEXT.title })).toBeInTheDocument();
    expect(calls.signOut).toBe(1);
    expect(window.localStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
    expect(screen.queryByText(GATE_TEXT.sessionExpired)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveValue("");

    await signInAgain(user, LONG_EMAIL);
    expect(await screen.findByLabelText(QUESTION_LABEL)).toHaveValue("");
  });
});

describe("401 while signed in (Req 4.2)", () => {
  it("a refused start returns to the Gate with a plain message; the draft comes back after sign-in", async () => {
    const { service, calls: authCalls } = sessionAuth();
    const { client: c, calls } = client([fixtures.repaired], { start401: true });
    const user = userEvent.setup();
    renderWith(<App client={c} loadConfig={noSignUpConfig} />, { auth: service });
    const typed = await typeDraft(user);
    await user.click(screen.getByRole("button", { name: LEXICON.containment.submit }));

    expect(await screen.findByText(GATE_TEXT.sessionExpired)).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveValue(LONG_EMAIL);
    expect(authCalls.signOut).toBe(1); // the stale local session is dropped once
    expect(window.localStorage.getItem(DRAFT_STORAGE_KEY)).toContain("(draft kept)");

    await signInAgain(user);
    expect(await screen.findByLabelText(QUESTION_LABEL)).toHaveValue(typed);
    // back where they were: step 2, ready to send again
    expect(screen.getByRole("button", { name: LEXICON.containment.submit })).toBeInTheDocument();
    expect(screen.queryByTestId("request-error")).not.toBeInTheDocument();
    expect(calls.start).toBe(1); // nothing was re-sent on the user's behalf
  });

  it("a 401 while polling stops polling, and the same user's inspection is polled again after sign-in", async () => {
    const { service } = sessionAuth();
    const { client: c, calls } = client([running, 401, fixtures.repaired]);
    const user = userEvent.setup();
    renderWith(<App client={c} loadConfig={noSignUpConfig} />, { auth: service });
    await typeDraft(user);
    await user.click(screen.getByRole("button", { name: LEXICON.containment.submit }));

    expect(await screen.findByText(GATE_TEXT.sessionExpired, {}, { timeout: 4000 })).toBeInTheDocument();
    const getsAtGate = calls.get;
    await new Promise((r) => setTimeout(r, 1500));
    expect(calls.get).toBe(getsAtGate); // polling stopped

    await signInAgain(user);
    expect(await screen.findByTestId("verdict-raw", {}, { timeout: 4000 })).toHaveTextContent("REPAIRED");
    expect(calls.start).toBe(1);
    // Real polling timers: up to 4 s + the 1.5 s quiet window + up to 4 s, over Vitest's 5 s default.
  }, 15_000);

  it("does not bounce to the Gate again on a second 401 straight after signing in", async () => {
    const { service, calls: authCalls } = sessionAuth();
    const { client: c, calls } = client([running, 401]);
    const user = userEvent.setup();
    renderWith(<App client={c} loadConfig={noSignUpConfig} />, { auth: service });
    await typeDraft(user);
    await user.click(screen.getByRole("button", { name: LEXICON.containment.submit }));
    await screen.findByText(GATE_TEXT.sessionExpired, {}, { timeout: 4000 });
    const getsAtGate = calls.get;

    await signInAgain(user);
    // The resumed poll is answered 401 again.
    await waitFor(() => expect(calls.get).toBe(getsAtGate + 1));
    const error = await screen
      .findByRole("button", { name: "Sign in again" })
      .then(() => screen.getByTestId("request-error"));
    expect(error).toHaveTextContent(PROXY_401);
    expect(screen.queryByRole("heading", { name: GATE_TEXT.title })).not.toBeInTheDocument();
    expect(authCalls.signOut).toBe(1);

    // The user can still choose to go back to the Gate.
    await user.click(screen.getByRole("button", { name: "Sign in again" }));
    expect(await screen.findByText(GATE_TEXT.sessionExpired)).toBeInTheDocument();
  });

  it("someone else signing in after a 401 gets an empty form, not the previous user's draft", async () => {
    const { service } = sessionAuth();
    const { client: c } = client([fixtures.repaired], { start401: true });
    const user = userEvent.setup();
    renderWith(<App client={c} loadConfig={noSignUpConfig} />, { auth: service });
    await typeDraft(user);
    await user.click(screen.getByRole("button", { name: LEXICON.containment.submit }));
    await screen.findByText(GATE_TEXT.sessionExpired);

    await signInAgain(user, "someone.else@questiondoctor.example");
    expect(await screen.findByLabelText(QUESTION_LABEL)).toHaveValue("");
    await waitFor(() => expect(window.localStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull());
  });

  it("after a reload the same user's stored draft is restored on sign-in", async () => {
    const { service } = sessionAuth();
    const user = userEvent.setup();
    const first = renderWith(<App client={client([running]).client} loadConfig={noSignUpConfig} />, {
      auth: service,
    });
    const typed = await typeDraft(user);
    await waitFor(() => expect(window.localStorage.getItem(DRAFT_STORAGE_KEY)).toContain("(draft kept)"));
    first.unmount(); // the page goes away; localStorage stays

    renderWith(<App client={client([running]).client} loadConfig={noSignUpConfig} />, { auth: service });
    expect(await screen.findByLabelText(QUESTION_LABEL)).toHaveValue(typed);
  });
});
