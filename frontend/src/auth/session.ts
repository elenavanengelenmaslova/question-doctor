import { createClient } from "@aws-amplifygen3/backend-client-js";
import { AUTH_MESSAGES, type AuthErrorKind } from "../themes/lexicon";

/**
 * Sign-in and sign-up through the Amplify Gen 3 backend. The URL and publishable key are inlined
 * at build (vite.config.ts `define`); both are public by design. The session is kept in a cookie on
 * the app's own host (`sessionStore: 'cookie'`) so the /api proxy can verify it server-side.
 *
 * When the build has no backend (local integration tests, component tests), `backendAvailable`
 * is false and the UI uses `localTestAuth` instead.
 *
 * Backend behaviour (measured on the local stack, design.md "Verified on the local stack (task 1.2)"):
 * - sign-up answers 200 with no session for new and existing addresses alike;
 * - sign-in of an unverified user is refused with 403 EMAIL_NOT_VERIFIED (the backend re-sends a link);
 * - resend always answers 200, and sends nothing within about 60 s of the last email;
 * - the verification link returns to `${origin}/?verified=1` without a session.
 */
export interface SignedInUser {
  id: string;
  email?: string;
  name?: string;
}

/** `kind` selects the lexicon message (`L.authError[kind]`); `message` is the same plain text. */
export type AuthResult = { ok: true } | { ok: false; kind: AuthErrorKind; message: string };

export interface AuthService {
  readonly backendAvailable: boolean;
  current(): Promise<SignedInUser | null>;
  signInWithPassword(email: string, password: string): Promise<AuthResult>;
  /** Creates the account and sends the verification email. Never signs in (no session). */
  signUpWithPassword(email: string, password: string, callbackURL: string): Promise<AuthResult>;
  resendVerification(email: string, callbackURL: string): Promise<AuthResult>;
  /**
   * Starts Google sign-in: asks the backend for Google's authorize URL and sends the browser there.
   * `ok` means the redirect started (the page is about to leave); the session exists only after
   * Google returns to the backend, which then redirects to `callbackURL`.
   */
  signInWithGoogle(callbackURL: string): Promise<AuthResult>;
  signOut(): Promise<void>;
}

/** Where the emailed verification link returns: the app's own origin (a trusted origin). */
export function verifiedCallbackURL(origin: string = window.location.origin): string {
  return `${origin}/?verified=1`;
}

/**
 * Where Google sign-in returns: the app's own root (a trusted origin). The app then opens in the
 * last chosen theme (`qd.theme`, default Containment Lab), Req 3.3.
 */
export function googleCallbackURL(origin: string = window.location.origin): string {
  return `${origin}/`;
}

/** True when the page was opened from the verification link. */
export function isVerifiedReturn(search: string = window.location.search): boolean {
  return new URLSearchParams(search).get("verified") === "1";
}

/**
 * The address a sign-up was made with, so the verified return can pre-fill the email.
 * Only the address is kept, never the password.
 */
const PENDING_EMAIL_KEY = "qd.pendingEmail";
export const pendingEmail = {
  read(): string | null {
    try {
      return window.localStorage.getItem(PENDING_EMAIL_KEY);
    } catch {
      return null;
    }
  },
  save(email: string): void {
    try {
      window.localStorage.setItem(PENDING_EMAIL_KEY, email);
    } catch {
      /* storage unavailable: the user types the email again */
    }
  },
  clear(): void {
    try {
      window.localStorage.removeItem(PENDING_EMAIL_KEY);
    } catch {
      /* nothing to clear */
    }
  },
};

/** The parts of a backend auth error the mapping needs (`AuthError` from auth-js has both). */
export interface BackendAuthError {
  code?: string | undefined;
  status?: number | undefined;
}

/** Maps a backend auth error to what the Gate tells the user. Pure; codes from task 1.2. */
export function authErrorKind(error: BackendAuthError): AuthErrorKind {
  switch (error.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
    case "invalid_credentials":
      return "wrongCredentials";
    case "EMAIL_NOT_VERIFIED":
    case "email_not_confirmed":
      return "notVerified";
    case "PASSWORD_TOO_SHORT":
      return "passwordTooShort";
    case "EMAIL_PASSWORD_SIGN_UP_DISABLED":
    case "signup_disabled":
      return "signUpClosed";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "rateLimited";
    case "PROVIDER_NOT_FOUND":
      return "googleNotConfigured";
    case "INVALID_CALLBACK_URL":
      return "badCallback";
  }
  if (error.status === 429) return "rateLimited";
  if (error.status === 0) return "unreachable";
  return "unknown";
}

export function failure(kind: AuthErrorKind): AuthResult {
  return { ok: false, kind, message: AUTH_MESSAGES[kind] };
}

function resultOf(error: BackendAuthError | null): AuthResult {
  return error ? failure(authErrorKind(error)) : { ok: true };
}

/** A thrown fetch (offline, DNS, CORS) is the service being unreachable, not an unknown failure. */
async function guarded(call: () => Promise<{ error: BackendAuthError | null }>): Promise<AuthResult> {
  try {
    return resultOf((await call()).error);
  } catch {
    return failure("unreachable");
  }
}

type Client = ReturnType<typeof createClient>;
export type AuthApi = Pick<
  Client["auth"],
  "getSession" | "signIn" | "signUp" | "signOut" | "resendVerificationEmail"
>;

/** The display name the backend requires on sign-up: the address's local part. */
function nameFor(email: string): string {
  return email.split("@")[0] || email;
}

/** Only an https authorize URL is followed (never `javascript:` or a plain-http page). */
function isHttpsUrl(url: string): boolean {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * The Amplify implementation over an auth client; exported for tests with a fake client and a
 * fake `navigate` (the browser redirect).
 */
export function amplifyAuthWith(
  auth: () => AuthApi,
  backendAvailable: boolean,
  navigate: (url: string) => void = (url) => window.location.assign(url),
): AuthService {
  return {
    backendAvailable,
    async current() {
      const { data } = await auth().getSession();
      const user = data.session?.user;
      return user ? { id: user.id, email: user.email ?? undefined, name: user.name ?? undefined } : null;
    },
    signInWithPassword: (email, password) => guarded(() => auth().signIn.email({ email, password })),
    signUpWithPassword: (email, password, callbackURL) =>
      guarded(() => auth().signUp.email({ email, password, name: nameFor(email), callbackURL })),
    resendVerification: (email, callbackURL) =>
      guarded(() => auth().resendVerificationEmail({ email, callbackURL })),
    // `signIn.social` (auth-js 1.0.0 types.d.mts) maps to POST /auth/sign-in/social and only
    // returns Google's authorize URL; the redirect is ours. An unconfigured provider comes back as
    // an error (PROVIDER_NOT_FOUND → googleNotConfigured), not a throw.
    async signInWithGoogle(callbackURL) {
      try {
        const { data, error } = await auth().signIn.social({ provider: "google", callbackURL });
        if (error) return failure(authErrorKind(error));
        const url = data?.url;
        if (!url || !isHttpsUrl(url)) return failure("unknown");
        navigate(url);
        return { ok: true };
      } catch {
        return failure("unreachable");
      }
    },
    async signOut() {
      await auth().signOut();
    },
  };
}

const BACKEND_URL = import.meta.env.AMPLIFY_BACKEND_URL as string | undefined;
const BACKEND_KEY = import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY as string | undefined;

let client: Client | undefined;
function backend(): Client {
  if (!client) client = createClient(BACKEND_URL!, BACKEND_KEY!, { auth: { sessionStore: "cookie" } });
  return client;
}

export const amplifyAuth: AuthService = amplifyAuthWith(
  () => backend().auth,
  Boolean(BACKEND_URL && BACKEND_KEY),
);

/**
 * Local test auth, used only when the build has no Amplify backend. Sign-in sets the cookie that
 * server/local.ts accepts under QD_LOCAL_TEST_AUTH=1; the deployed proxy never accepts it.
 *
 * It mirrors the backend's sign-up behaviour so browser tests need no mail server:
 * - an address that never signed up here signs in with any password (the existing test sign-in);
 * - sign-up stores the account unverified in `localStorage` (`qd.testAccounts`), answers ok with no
 *   session, and answers the same for an address that already has an account;
 * - an unverified account is refused with `notVerified`, a wrong password with `wrongCredentials`;
 * - tests mark an account verified with `markLocalTestAccountVerified` (the stand-in for the link).
 */
export const LOCAL_TEST_ACCOUNTS_KEY = "qd.testAccounts";
const MIN_PASSWORD_LENGTH = 12;

interface LocalTestAccount {
  passwordHash: string;
  verified: boolean;
}

function readAccounts(): Record<string, LocalTestAccount> {
  try {
    return JSON.parse(window.localStorage.getItem(LOCAL_TEST_ACCOUNTS_KEY) ?? "{}") as Record<
      string,
      LocalTestAccount
    >;
  } catch {
    return {};
  }
}

function writeAccounts(accounts: Record<string, LocalTestAccount>): void {
  window.localStorage.setItem(LOCAL_TEST_ACCOUNTS_KEY, JSON.stringify(accounts));
}

/** Test-only accounts still never keep a password in clear text. */
async function hash(password: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(password));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

const normalise = (email: string) => email.trim().toLowerCase();

/** The local stand-in for opening the verification link. Returns false if there is no such account. */
export function markLocalTestAccountVerified(email: string): boolean {
  const accounts = readAccounts();
  const account = accounts[normalise(email)];
  if (!account) return false;
  account.verified = true;
  writeAccounts(accounts);
  return true;
}

function isOwnOrigin(url: string): boolean {
  try {
    return new URL(url).origin === window.location.origin;
  } catch {
    return false;
  }
}

export const localTestAuth: AuthService = {
  backendAvailable: false,
  async current() {
    const m = /(?:^|;\s*)qd-test-user=([A-Za-z0-9_-]+)/.exec(document.cookie);
    return m ? { id: m[1]!, email: "tester@local.test", name: "Local tester" } : null;
  },
  async signInWithPassword(email, password) {
    const account = readAccounts()[normalise(email)];
    if (account) {
      // Like the backend: a wrong password is refused before the verification state is revealed.
      if (account.passwordHash !== (await hash(password))) return failure("wrongCredentials");
      if (!account.verified) return failure("notVerified");
    }
    const id = email.replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 64) || "tester";
    document.cookie = `qd-test-user=${id}; path=/; samesite=lax`;
    return { ok: true };
  },
  async signUpWithPassword(email, password, callbackURL) {
    if (password.length < MIN_PASSWORD_LENGTH) return failure("passwordTooShort");
    if (!isOwnOrigin(callbackURL)) return failure("badCallback");
    const accounts = readAccounts();
    const key = normalise(email);
    // An existing address gets the same answer and is left unchanged (no enumeration).
    if (!accounts[key]) {
      accounts[key] = { passwordHash: await hash(password), verified: false };
      writeAccounts(accounts);
    }
    return { ok: true };
  },
  async resendVerification(_email, callbackURL) {
    // The backend answers 200 whether or not it sent anything; so does this.
    return isOwnOrigin(callbackURL) ? { ok: true } : failure("badCallback");
  },
  // The local build has no backend and therefore no Google provider: the same answer the backend
  // gives when `socialProviders.google` is missing (PROVIDER_NOT_FOUND).
  async signInWithGoogle() {
    return failure("googleNotConfigured");
  },
  async signOut() {
    document.cookie = "qd-test-user=; path=/; max-age=0";
  },
};

export const defaultAuth: AuthService = amplifyAuth.backendAvailable ? amplifyAuth : localTestAuth;
