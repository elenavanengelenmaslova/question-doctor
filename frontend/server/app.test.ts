// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import type { Authenticate, Caller } from "./auth.js";
import { configFromEnv } from "./config.js";
import type { UpstreamCall, UpstreamRequest } from "./signer.js";

const config = { ...configFromEnv({}), startsPerUserPerHour: 2, readsPerUserPerMinute: 3 };
/** Test sessions: `u=<id>` is a verified user; `v=no` makes it unverified, `v=missing` drops the field. */
const asUser: Authenticate = async (h) => {
  const cookie = h.get("cookie") ?? "";
  const id = /(?:^|;\s*)u=([^;]+)/.exec(cookie)?.[1];
  if (!id) return null;
  if (cookie.includes("v=no")) return { userId: id, emailVerified: false };
  // A caller whose verification state is unknown, as a careless Authenticate might return it.
  if (cookie.includes("v=missing")) return { userId: id } as unknown as Caller;
  return { userId: id, emailVerified: true };
};

function harness(
  answer: { status: number; body: string } | Error = {
    status: 202,
    body: '{"inspectionId":"abc","status":"ACCEPTED"}',
  },
) {
  const calls: UpstreamRequest[] = [];
  const logs: Record<string, unknown>[] = [];
  const upstream: UpstreamCall = async (r) => {
    calls.push(r);
    if (answer instanceof Error) throw answer;
    return answer;
  };
  const app = createApp({ config, upstream, authenticate: asUser, log: (l) => logs.push(l) });
  return { app, calls, logs };
}

const post = (cookie?: string, body = '{"stem":"secret question text"}', type = "application/json") =>
  new Request("http://x/api/inspections", {
    method: "POST",
    headers: { "content-type": type, ...(cookie ? { cookie } : {}) },
    body,
  });

describe("proxy", () => {
  it("refuses unauthenticated calls with 401 and never calls the API", async () => {
    const { app, calls } = harness();
    const r = await app.fetch(post());
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ error: "Please sign in to run an inspection." });
    const g = await app.fetch(new Request("http://x/api/inspections/abc"));
    expect(g.status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it.each([
    ["emailVerified false", "u=eve; v=no"],
    ["emailVerified missing", "u=eve; v=missing"],
  ])(
    "treats a session with %s as signed out on every gated route, without calling the API",
    async (_, cookie) => {
      const { app, calls } = harness();
      const signedOut = await (await app.fetch(post())).json();
      for (const request of [
        post(cookie),
        new Request("http://x/api/inspections/abc", { headers: { cookie } }),
        new Request("http://x/api/diag", { headers: { cookie } }),
      ]) {
        const r = await app.fetch(request);
        expect(r.status).toBe(401);
        // Exactly the signed-out answer: nothing says the account exists or is unverified.
        expect(await r.json()).toEqual(signedOut);
      }
      expect(calls).toHaveLength(0);
    },
  );

  it("keeps /api/health public for no session and for an unverified one", async () => {
    const { app, calls } = harness();
    for (const headers of [{}, { cookie: "u=eve; v=no" }]) {
      const r = await app.fetch(new Request("http://x/api/health", { headers }));
      expect(r.status).toBe(200);
      expect(await r.json()).toMatchObject({ status: "ok" });
    }
    expect(calls).toHaveLength(0);
  });

  it("serves /api/config publicly: no session, unverified, verified, all the same three booleans", async () => {
    const { app, calls, logs } = harness();
    for (const headers of [
      {},
      { cookie: "u=eve; v=no" },
      { cookie: "u=eve; v=missing" },
      { cookie: "u=a" },
    ]) {
      const r = await app.fetch(new Request("http://x/api/config", { headers }));
      expect(r.status).toBe(200);
      expect(r.headers.get("cache-control")).toBe("no-store");
      const body = (await r.json()) as Record<string, unknown>;
      expect(body).toEqual({ signUp: true, google: false, narrator: true });
      expect(Object.keys(body).sort()).toEqual(["google", "narrator", "signUp"]);
      expect(Object.values(body).every((v) => typeof v === "boolean")).toBe(true);
    }
    expect(calls).toHaveLength(0);
    expect(logs).toEqual(
      Array(4).fill({
        msg: "proxy",
        method: "GET",
        route: "/api/config",
        status: 200,
        ms: expect.any(Number),
      }),
    );
  });

  it("/api/config reflects the configured flags and works with no API or auth configured", async () => {
    const flagged = { ...config, features: { signUp: false, google: true, narrator: false } };
    const app = createApp({ config: flagged, upstream: undefined, authenticate: undefined, log: () => {} });
    const r = await app.fetch(new Request("http://x/api/config"));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ signUp: false, google: true, narrator: false });
  });

  it("logs a rejected unverified request without the email or user id", async () => {
    const { app, logs } = harness();
    await app.fetch(post("u=eve.unverified@questiondoctor.example; v=no"));
    const line = JSON.stringify(logs);
    expect(line).not.toContain("eve.unverified");
    expect(line).not.toContain("questiondoctor.example");
    expect(line).not.toContain("secret question text");
    expect(logs).toEqual([expect.objectContaining({ method: "POST", status: 401 })]);
  });

  it("forwards a signed-in POST unchanged and passes 202 through", async () => {
    const { app, calls } = harness();
    const r = await app.fetch(post("u=alice"));
    expect(r.status).toBe(202);
    expect(await r.json()).toEqual({ inspectionId: "abc", status: "ACCEPTED" });
    expect(calls).toEqual([
      { method: "POST", path: "/v1/inspections", body: '{"stem":"secret question text"}' },
    ]);
  });

  it("passes a FAILED inspection through as HTTP 200 and an API 400 through as 400", async () => {
    const failed = '{"inspectionId":"abc","status":"FAILED","failureReason":"TIMEOUT"}';
    const ok = await harness({ status: 200, body: failed }).app.fetch(
      new Request("http://x/api/inspections/abc", { headers: { cookie: "u=a" } }),
    );
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe(failed);
    const bad = await harness({ status: 400, body: '{"error":"bad"}' }).app.fetch(post("u=a"));
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: "bad" });
  });

  it("rate-limits starts per user without calling the API", async () => {
    const { app, calls } = harness();
    expect((await app.fetch(post("u=bob"))).status).toBe(202);
    expect((await app.fetch(post("u=bob"))).status).toBe(202);
    expect((await app.fetch(post("u=bob"))).status).toBe(429);
    expect((await app.fetch(post("u=carol"))).status).toBe(202);
    expect(calls).toHaveLength(3);
  });

  it("rejects malformed ids, wrong content type and unknown routes before the API", async () => {
    const { app, calls } = harness();
    expect(
      (await app.fetch(new Request("http://x/api/inspections/..%2Fadmin", { headers: { cookie: "u=a" } })))
        .status,
    ).toBe(404);
    expect((await app.fetch(post("u=a", "x", "text/plain"))).status).toBe(415);
    expect((await app.fetch(new Request("http://x/api/other", { headers: { cookie: "u=a" } }))).status).toBe(
      404,
    );
    expect(calls).toHaveLength(0);
  });

  // Req 5.2: a start body over the proxy's limit (512 KB, far above the backend's own field limits)
  // is refused with 413 before the start limit is counted and before the API is called.
  it("refuses an oversized start body with 413 and never calls the API", async () => {
    const { app, calls } = harness();
    const big = JSON.stringify({ stem: "x".repeat(512 * 1024 + 1) });
    const r = await app.fetch(post("u=big", big));
    expect(r.status).toBe(413);
    expect(await r.json()).toEqual({ error: "The request body is too large." });
    expect(calls).toHaveLength(0);
    // The refused body did not use up a start: the user's limit (2 per hour here) is untouched.
    expect((await app.fetch(post("u=big"))).status).toBe(202);
    expect((await app.fetch(post("u=big"))).status).toBe(202);
  });

  it("answers 502 with a safe message when the API cannot be reached", async () => {
    const r = await harness(new Error("connect ECONNREFUSED 10.0.0.1 secret-host")).app.fetch(post("u=a"));
    expect(r.status).toBe(502);
    const text = await r.text();
    expect(text).not.toContain("ECONNREFUSED");
    expect(text).not.toContain("secret-host");
  });

  it("is unavailable (503) when no API or auth is configured", async () => {
    const app = createApp({ config, upstream: undefined, authenticate: undefined, log: () => {} });
    expect((await app.fetch(post("u=a"))).status).toBe(503);
  });

  it("logs no content: no body, no user id, no inspection id", async () => {
    const { app, logs } = harness();
    await app.fetch(post("u=alice"));
    const line = JSON.stringify(logs);
    expect(line).not.toContain("secret question text");
    expect(line).not.toContain("alice");
    expect(logs[0]).toMatchObject({ method: "POST", status: 202 });
  });
});
