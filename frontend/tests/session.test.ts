import { act, render } from "@testing-library/react";
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "../src/auth/AuthContext";
import {
  amplifyAuthWith,
  authErrorKind,
  googleCallbackURL,
  isVerifiedReturn,
  localTestAuth,
  markLocalTestAccountVerified,
  pendingEmail,
  verifiedCallbackURL,
  type AuthApi,
  type AuthResult,
  type AuthService,
} from "../src/auth/session";
import { AUTH_MESSAGES, LEXICON, type AuthErrorKind } from "../src/themes/lexicon";

const ORIGIN = window.location.origin;
const CALLBACK = `${ORIGIN}/?verified=1`;

describe("authErrorKind (codes measured in task 1.2)", () => {
  it.each<[string | undefined, number | undefined, AuthErrorKind]>([
    ["INVALID_EMAIL_OR_PASSWORD", 401, "wrongCredentials"],
    ["EMAIL_NOT_VERIFIED", 403, "notVerified"],
    ["PASSWORD_TOO_SHORT", 400, "passwordTooShort"],
    ["INVALID_CALLBACK_URL", 403, "badCallback"],
    ["EMAIL_PASSWORD_SIGN_UP_DISABLED", 400, "signUpClosed"],
    ["over_request_rate_limit", 429, "rateLimited"],
    ["PROVIDER_NOT_FOUND", 404, "googleNotConfigured"],
    [undefined, 429, "rateLimited"],
    [undefined, 0, "unreachable"],
    ["SOMETHING_NEW", 500, "unknown"],
    [undefined, undefined, "unknown"],
  ])("%s / %s → %s", (code, status, kind) => {
    expect(authErrorKind({ code, status })).toBe(kind);
  });

  it("the messages are the plain words the design asks for, the same in every theme", () => {
    expect(AUTH_MESSAGES.notVerified).toBe("Your email is not verified yet. We sent the link again.");
    expect(AUTH_MESSAGES.rateLimited).toBe("Too many tries. Wait a minute.");
    for (const theme of ["containment", "mad", "pro"] as const)
      expect(LEXICON[theme].authError).toEqual(AUTH_MESSAGES);
  });
});

describe("verification link helpers", () => {
  it("returns to the app's own origin and recognises the return", () => {
    expect(verifiedCallbackURL("http://localhost:5174")).toBe("http://localhost:5174/?verified=1");
    expect(isVerifiedReturn("?verified=1")).toBe(true);
    expect(isVerifiedReturn("?verified=0")).toBe(false);
    expect(isVerifiedReturn("")).toBe(false);
  });
});

function fakeClient(errors: { signIn?: object | null; signUp?: object | null; resend?: object | null } = {}) {
  const api = {
    getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
    signIn: { email: vi.fn(async () => ({ data: null, error: errors.signIn ?? null })), social: vi.fn() },
    signUp: {
      email: vi.fn(async () => ({ data: { user: null, session: null }, error: errors.signUp ?? null })),
    },
    resendVerificationEmail: vi.fn(async () => ({ data: null, error: errors.resend ?? null })),
    signOut: vi.fn(async () => ({ error: null })),
  };
  return { api, service: amplifyAuthWith(() => api as unknown as AuthApi, true) };
}

describe("amplify auth calls", () => {
  it("signs up with the local part as name and the app's callback", async () => {
    const { api, service } = fakeClient();
    expect(
      await service.signUpWithPassword("ada.l@questiondoctor.example", "correct-horse-1", CALLBACK),
    ).toEqual({ ok: true });
    expect(api.signUp.email).toHaveBeenCalledWith({
      email: "ada.l@questiondoctor.example",
      password: "correct-horse-1",
      name: "ada.l",
      callbackURL: CALLBACK,
    });
  });

  it("resends with one object { email, callbackURL }", async () => {
    const { api, service } = fakeClient();
    expect(await service.resendVerification("ada@questiondoctor.example", CALLBACK)).toEqual({ ok: true });
    expect(api.resendVerificationEmail).toHaveBeenCalledWith({
      email: "ada@questiondoctor.example",
      callbackURL: CALLBACK,
    });
  });

  it("maps backend errors to a kind and its plain message", async () => {
    const { service } = fakeClient({
      signIn: { code: "EMAIL_NOT_VERIFIED", status: 403 },
      signUp: { code: "PASSWORD_TOO_SHORT", status: 400 },
    });
    expect(await service.signInWithPassword("a@b.example", "x")).toEqual({
      ok: false,
      kind: "notVerified",
      message: AUTH_MESSAGES.notVerified,
    });
    expect(await service.signUpWithPassword("a@b.example", "short", CALLBACK)).toMatchObject({
      kind: "passwordTooShort",
    });
  });

  it("a thrown request is 'unreachable'", async () => {
    const { api, service } = fakeClient();
    api.signUp.email.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    expect(await service.signUpWithPassword("a@b.example", "long-enough-pw", CALLBACK)).toMatchObject({
      kind: "unreachable",
    });
  });
});

describe("Google sign-in (Req 3)", () => {
  const GOOGLE_CALLBACK = `${ORIGIN}/`;
  const AUTHORIZE = "https://accounts.google.test/o/oauth2/auth?client_id=x";

  function googleClient(answer: () => Promise<unknown>) {
    const navigate = vi.fn();
    const api = { signIn: { email: vi.fn(), social: vi.fn(answer) } };
    return { api, navigate, service: amplifyAuthWith(() => api as unknown as AuthApi, true, navigate) };
  }

  it("the callback is the app's own root", () => {
    expect(googleCallbackURL("https://preview.example.test")).toBe("https://preview.example.test/");
  });

  it("asks for provider google with the callback, then sends the browser to the authorize URL", async () => {
    const { api, navigate, service } = googleClient(async () => ({
      data: { provider: "google", url: AUTHORIZE },
      error: null,
    }));
    expect(await service.signInWithGoogle(GOOGLE_CALLBACK)).toEqual({ ok: true });
    expect(api.signIn.social).toHaveBeenCalledWith({ provider: "google", callbackURL: GOOGLE_CALLBACK });
    expect(navigate).toHaveBeenCalledWith(AUTHORIZE);
  });

  it.each<[string, () => Promise<unknown>, AuthErrorKind]>([
    [
      "provider not configured",
      async () => ({ data: null, error: { code: "PROVIDER_NOT_FOUND", status: 404 } }),
      "googleNotConfigured",
    ],
    [
      "untrusted callback",
      async () => ({ data: null, error: { code: "INVALID_CALLBACK_URL", status: 403 } }),
      "badCallback",
    ],
    ["no URL", async () => ({ data: { provider: "google", url: null }, error: null }), "unknown"],
    [
      "a non-https URL",
      async () => ({ data: { provider: "google", url: "javascript:alert(1)" }, error: null }),
      "unknown",
    ],
    ["a thrown request", async () => Promise.reject(new TypeError("Failed to fetch")), "unreachable"],
  ])("%s → %s, and no redirect", async (_name, answer, kind) => {
    const { navigate, service } = googleClient(answer);
    expect(await service.signInWithGoogle(GOOGLE_CALLBACK)).toEqual({
      ok: false,
      kind,
      message: AUTH_MESSAGES[kind],
    });
    expect(navigate).not.toHaveBeenCalled();
  });

  it("the auth context passes the app's root as the callback", async () => {
    const signInWithGoogle = vi.fn(async () => ({ ok: true }) as AuthResult);
    let auth: ReturnType<typeof useAuth> | undefined;
    function Probe() {
      auth = useAuth();
      return null;
    }
    const service: AuthService = { ...localTestAuth, signInWithGoogle };
    render(createElement(AuthProvider, { service, children: createElement(Probe) }));
    await act(() => auth!.signInWithGoogle());
    expect(signInWithGoogle).toHaveBeenCalledWith(GOOGLE_CALLBACK);
  });

  it("the local test auth answers like a backend without the provider", async () => {
    expect(await localTestAuth.signInWithGoogle(GOOGLE_CALLBACK)).toMatchObject({
      kind: "googleNotConfigured",
    });
  });
});

describe("qd.pendingEmail", () => {
  let auth: ReturnType<typeof useAuth>;
  function Probe() {
    auth = useAuth();
    return null;
  }
  function mount(service: AuthService) {
    render(createElement(AuthProvider, { service, children: createElement(Probe) }));
  }
  const ok: AuthResult = { ok: true };
  const service = (overrides: Partial<AuthService> = {}): AuthService => ({
    backendAvailable: true,
    current: async () => null,
    signInWithPassword: async () => ok,
    signUpWithPassword: async () => ok,
    resendVerification: async () => ok,
    signInWithGoogle: async () => ok,
    signOut: async () => {},
    ...overrides,
  });

  it("is saved on sign-up, kept on a failed sign-in, cleared on a successful one", async () => {
    let refuse = true;
    const signUp = vi.fn(async () => ok);
    mount(
      service({
        signUpWithPassword: signUp,
        signInWithPassword: async () => (refuse ? { ok: false, kind: "notVerified", message: "" } : ok),
      }),
    );
    await act(() => auth.signUpWithPassword("ada@questiondoctor.example", "correct-horse-1"));
    expect(signUp).toHaveBeenCalledWith("ada@questiondoctor.example", "correct-horse-1", CALLBACK);
    expect(pendingEmail.read()).toBe("ada@questiondoctor.example");
    await act(() => auth.signInWithPassword("ada@questiondoctor.example", "correct-horse-1"));
    expect(pendingEmail.read()).toBe("ada@questiondoctor.example");
    refuse = false;
    await act(() => auth.signInWithPassword("ada@questiondoctor.example", "correct-horse-1"));
    expect(pendingEmail.read()).toBeNull();
  });

  it("is not saved when sign-up fails", async () => {
    mount(
      service({ signUpWithPassword: async () => ({ ok: false, kind: "passwordTooShort", message: "" }) }),
    );
    await act(() => auth.signUpWithPassword("ada@questiondoctor.example", "short"));
    expect(pendingEmail.read()).toBeNull();
  });
});

/**
 * A fake backend that answers as the local stack did in task 1.2, so the local test auth can be
 * checked against the same behaviour, step by step.
 */
function measuredBackend() {
  const users = new Map<string, { password: string; verified: boolean }>();
  const ok = { data: null, error: null };
  const err = (code: string, status: number) => ({ data: null, error: { code, status } });
  const api = {
    getSession: async () => ({ data: { session: null }, error: null }),
    signIn: {
      email: async ({ email, password }: { email: string; password: string }) => {
        const u = users.get(email);
        if (!u || u.password !== password) return err("INVALID_EMAIL_OR_PASSWORD", 401);
        if (!u.verified) return err("EMAIL_NOT_VERIFIED", 403);
        return ok;
      },
    },
    signUp: {
      email: async ({
        email,
        password,
        callbackURL,
      }: {
        email: string;
        password: string;
        callbackURL: string;
      }) => {
        if (password.length < 12) return err("PASSWORD_TOO_SHORT", 400);
        if (!callbackURL.startsWith(ORIGIN + "/")) return err("INVALID_CALLBACK_URL", 403);
        if (!users.has(email)) users.set(email, { password, verified: false });
        return { data: { user: null, session: null }, error: null };
      },
    },
    resendVerificationEmail: async () => ok,
    signOut: async () => ({ error: null }),
  };
  return {
    service: amplifyAuthWith(() => api as unknown as AuthApi, true),
    verify: (email: string) => (users.get(email)!.verified = true),
  };
}

describe("local test auth matches the measured backend", () => {
  beforeEach(() => {
    document.cookie = "qd-test-user=; path=/; max-age=0";
  });

  const email = "new-user@questiondoctor.example";
  const password = "correct-horse-battery";

  it("gives the same answer at every step of sign-up → refused → verify → sign-in", async () => {
    const backend = measuredBackend();
    const steps: Array<[string, (s: AuthService) => Promise<AuthResult>]> = [
      ["short password", (s) => s.signUpWithPassword(email, "too-short", CALLBACK)],
      [
        "untrusted callback",
        (s) => s.signUpWithPassword(email, password, "https://evil.example/?verified=1"),
      ],
      ["sign-up", (s) => s.signUpWithPassword(email, password, CALLBACK)],
      ["sign-up again", (s) => s.signUpWithPassword(email, "another-long-password", CALLBACK)],
      ["unverified, wrong password", (s) => s.signInWithPassword(email, "wrong-password-123")],
      ["unverified, right password", (s) => s.signInWithPassword(email, password)],
      ["resend", (s) => s.resendVerification(email, CALLBACK)],
    ];
    for (const [name, step] of steps) {
      const expected = await step(backend.service);
      expect({ name, result: await step(localTestAuth) }).toEqual({ name, result: expected });
    }
    // Nothing above signed the local user in.
    expect(await localTestAuth.current()).toBeNull();

    backend.verify(email);
    expect(markLocalTestAccountVerified(email)).toBe(true);
    expect(await localTestAuth.signInWithPassword(email, password)).toEqual(
      await backend.service.signInWithPassword(email, password),
    );
    expect(await localTestAuth.current()).not.toBeNull();
  });

  it("keeps the existing any-password sign-in for addresses that never signed up", async () => {
    expect(await localTestAuth.signInWithPassword("tester@local.test", "local-test-only")).toEqual({
      ok: true,
    });
    expect(await localTestAuth.current()).not.toBeNull();
  });

  it("never stores the password in clear text", async () => {
    await localTestAuth.signUpWithPassword(email, password, CALLBACK);
    expect(window.localStorage.getItem("qd.testAccounts")).not.toContain(password);
  });

  it("marking an unknown address verified does nothing", () => {
    expect(markLocalTestAccountVerified("nobody@questiondoctor.example")).toBe(false);
  });
});
