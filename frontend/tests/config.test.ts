import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CONFIG_FALLBACK, fetchAppConfig, useAppConfig, type AppConfig } from "../src/api/config";

const answer = (status: number, body: string) =>
  vi.fn(async () => new Response(body, { status, headers: { "content-type": "application/json" } }));

describe("fetchAppConfig", () => {
  it("reads the three flags from /api/config on the same origin, uncached", async () => {
    const fetchImpl = answer(200, '{"signUp":true,"google":false,"narrator":true}');
    expect(await fetchAppConfig("/api", fetchImpl)).toEqual({ signUp: true, google: false, narrator: true });
    expect(fetchImpl).toHaveBeenCalledWith(
      "/api/config",
      expect.objectContaining({ method: "GET", credentials: "same-origin", cache: "no-store" }),
    );
  });

  it("fails closed (everything off) on a network error", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await fetchAppConfig("/api", fetchImpl)).toEqual({
      signUp: false,
      google: false,
      narrator: false,
    });
  });

  it.each([
    [404, '{"error":"Not found."}'],
    [500, '{"error":"The proxy had an internal error."}'],
    [503, '{"signUp":true,"google":true,"narrator":true}'],
  ])("fails closed on HTTP %i", async (status, body) => {
    expect(await fetchAppConfig("/api", answer(status, body))).toEqual(CONFIG_FALLBACK);
  });

  it.each(["not json", "null", "[]", '"true"'])("fails closed on an unreadable body %j", async (body) => {
    expect(await fetchAppConfig("/api", answer(200, body))).toEqual(CONFIG_FALLBACK);
  });

  it("turns off any flag that is not exactly true, and ignores extra keys", async () => {
    const fetchImpl = answer(200, '{"signUp":"true","google":1,"narrator":true,"admin":true}');
    expect(await fetchAppConfig("/api", fetchImpl)).toEqual({ signUp: false, google: false, narrator: true });
  });
});

describe("useAppConfig", () => {
  it("is null while loading, then the flags", async () => {
    const flags: AppConfig = { signUp: true, google: true, narrator: false };
    let resolve!: (c: AppConfig) => void;
    const load = () => new Promise<AppConfig>((r) => (resolve = r));
    const { result } = renderHook(() => useAppConfig(load));
    expect(result.current).toBeNull();
    resolve(flags);
    await waitFor(() => expect(result.current).toEqual(flags));
  });

  it("does not update after unmount", async () => {
    let resolve!: (c: AppConfig) => void;
    const load = () => new Promise<AppConfig>((r) => (resolve = r));
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { result, unmount } = renderHook(() => useAppConfig(load));
    unmount();
    resolve({ signUp: true, google: true, narrator: true });
    await Promise.resolve();
    expect(result.current).toBeNull();
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});

describe("fetchAppConfig, missing keys", () => {
  it("turns off a flag the server did not send", async () => {
    expect(await fetchAppConfig("/api", answer(200, '{"signUp":true}'))).toEqual({
      signUp: true,
      google: false,
      narrator: false,
    });
  });
});
