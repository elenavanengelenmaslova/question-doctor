// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { amplifySessionAuth, callerFromUser } from "./auth.js";

// Stands in for the backend's `GET /auth/get-session` answer; the SDK itself is not under test.
const { getUser, createServerAuth } = vi.hoisted(() => {
  const getUser = vi.fn();
  return { getUser, createServerAuth: vi.fn((_options: unknown) => ({ getUser })) };
});
vi.mock("@aws-amplifygen3/auth-js/server", () => ({ createServerAuth }));

const withCookie = new Headers({ cookie: "amplify-session=abc" });
const authenticate = amplifySessionAuth("https://backend.example/", "pk_test");

describe("callerFromUser", () => {
  it("is verified only when emailVerified is exactly true", () => {
    expect(callerFromUser({ id: "u1", emailVerified: true })).toEqual({ userId: "u1", emailVerified: true });
    expect(callerFromUser({ id: "u1", emailVerified: false })).toEqual({
      userId: "u1",
      emailVerified: false,
    });
    // Absent (e.g. a user rebuilt from JWT claims) fails closed.
    expect(callerFromUser({ id: "u1" })).toEqual({ userId: "u1", emailVerified: false });
  });

  it("is no caller without a user id", () => {
    expect(callerFromUser(null)).toBeNull();
    expect(callerFromUser(undefined)).toBeNull();
    expect(callerFromUser({ emailVerified: true })).toBeNull();
  });
});

describe("amplifySessionAuth", () => {
  beforeEach(() => {
    getUser.mockReset();
    createServerAuth.mockClear();
  });

  it("asks the backend with the request's cookie and maps the verified user", async () => {
    getUser.mockResolvedValue({
      data: { user: { id: "u1", email: "a@x.example", emailVerified: true } },
      error: null,
    });
    expect(await authenticate(withCookie)).toEqual({ userId: "u1", emailVerified: true });
    expect(createServerAuth).toHaveBeenCalledWith({
      baseUrl: "https://backend.example/auth",
      publishableKey: "pk_test",
      headers: { cookie: "amplify-session=abc" },
    });
  });

  it("marks an unverified or flagless user unverified", async () => {
    getUser.mockResolvedValueOnce({ data: { user: { id: "u1", emailVerified: false } }, error: null });
    expect(await authenticate(withCookie)).toEqual({ userId: "u1", emailVerified: false });
    getUser.mockResolvedValueOnce({ data: { user: { id: "u1" } }, error: null });
    expect(await authenticate(withCookie)).toEqual({ userId: "u1", emailVerified: false });
  });

  it("is signed out with no cookie, a backend error, no user, or a thrown call", async () => {
    expect(await authenticate(new Headers())).toBeNull();
    expect(createServerAuth).not.toHaveBeenCalled();
    getUser.mockResolvedValueOnce({
      data: { user: { id: "u1", emailVerified: true } },
      error: { code: "X" },
    });
    expect(await authenticate(withCookie)).toBeNull();
    getUser.mockResolvedValueOnce({ data: { user: null }, error: null });
    expect(await authenticate(withCookie)).toBeNull();
    getUser.mockRejectedValueOnce(new Error("network"));
    expect(await authenticate(withCookie)).toBeNull();
  });
});
