import { createServerAuth } from "@aws-amplifygen3/auth-js/server";

/**
 * The signed-in caller, as far as the proxy needs to know: an opaque id for rate limiting, and
 * whether the account's email address is verified. The gate in app.ts lets a caller through only
 * when `emailVerified` is exactly `true` (Requirement 2.8); never log either field.
 */
export interface Caller {
  userId: string;
  emailVerified: boolean;
}

/** Resolves the signed-in caller of a request, or null when there is no live session. */
export type Authenticate = (headers: Headers) => Promise<Caller | null>;

/** The part of the backend's user record the proxy reads (`User` in `@aws-amplifygen3/auth-js`). */
interface BackendUser {
  id?: string;
  emailVerified?: boolean;
}

/**
 * Maps the backend's user to a caller, failing closed: no id means no caller, and an
 * `emailVerified` that is missing or anything but `true` counts as unverified. The field is
 * optional in the SDK's `User` type, and a user rebuilt from JWT claims (when the backend's user
 * read fails) carries no `emailVerified` at all, so "absent" must never read as verified.
 */
export function callerFromUser(user: BackendUser | null | undefined): Caller | null {
  if (!user?.id) return null;
  return { userId: user.id, emailVerified: user.emailVerified === true };
}

/**
 * Verifies the Amplify Gen 3 backend session server-side. The browser client keeps its session in
 * a cookie on the app's own host (`sessionStore: 'cookie'`); `getUser()` asks the backend for the
 * user that session belongs to, so a forged or expired cookie reads as signed out.
 */
export function amplifySessionAuth(backendUrl: string, publishableKey: string): Authenticate {
  const baseUrl = `${backendUrl.replace(/\/+$/, "")}/auth`;
  return async (headers) => {
    const cookie = headers.get("cookie");
    if (!cookie) return null;
    try {
      const auth = createServerAuth({ baseUrl, publishableKey, headers: { cookie } });
      const { data, error } = await auth.getUser();
      if (error) return null;
      return callerFromUser(data.user);
    } catch {
      return null;
    }
  };
}
