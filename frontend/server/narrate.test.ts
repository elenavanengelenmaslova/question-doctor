// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createApp, NARRATION_CACHE_TTL_MS } from "./app.js";
import type { Authenticate } from "./auth.js";
import type { NarratorModel } from "./bedrockComplete.js";
import { configFromEnv, type ProxyConfig } from "./config.js";
import { LruCache } from "./lruCache.js";
import { explanationItems, systemPrompt, userPrompt } from "./narrator.js";
import type { UpstreamCall, UpstreamRequest } from "./signer.js";

const ID = "AbCdEfGhIjKlMnOpQrStUvWxYz012345";
const ID2 = "ZyXwVuTsRqPoNmLkJiHgFeDcBa543210";
const SECRET = "SECRET-EXPLANATION-7f3a";
const STEM = "SECRET-STEM-which-service";

/** A COMPLETED report in the openapi.yaml shape, with content that must never be logged. */
const report = {
  verdict: "REPAIRED",
  attempts: 1,
  original: { stem: STEM, options: [{ id: "a", text: "SECRET-OPTION-a", isCorrect: true }] },
  review: {
    assessments: [
      {
        dimension: "FACTUAL_CORRECTNESS",
        explanation: `The marked answer (c) is incorrect. ${SECRET}`,
        suggestions: [{ message: "Mark option b." }],
      },
      { dimension: "CLARITY_AND_AMBIGUITY", explanation: "The stem is clear." },
    ],
  },
  changes: [{ what: "Changed the key to b.", why: "Option b is correct." }],
};
const completed = (r: unknown = report) =>
  JSON.stringify({ inspectionId: ID, status: "COMPLETED", report: r });

const asUser: Authenticate = async (h) => {
  const cookie = h.get("cookie") ?? "";
  const id = /(?:^|;\s*)u=([^;]+)/.exec(cookie)?.[1];
  if (!id) return null;
  return { userId: id, emailVerified: !cookie.includes("v=no") };
};

/** Echoes every note back with a neutral prefix that passes validation in both themes. */
const echo =
  (prefix = "Duty note:"): NarratorModel =>
  async (_system, user) => {
    const { notes } = JSON.parse(user) as { notes: { id: string; text: string }[] };
    return {
      text: JSON.stringify({ items: notes.map((n) => ({ id: n.id, text: `${prefix} ${n.text}` })) }),
      inputTokens: 11,
      outputTokens: 22,
    };
  };

function harness(
  opts: {
    answer?: (r: UpstreamRequest) => { status: number; body: string };
    model?: NarratorModel;
    config?: Partial<ProxyConfig>;
    narrator?: boolean;
  } = {},
) {
  const upstreamCalls: UpstreamRequest[] = [];
  const modelCalls: { system: string; user: string }[] = [];
  const logs: Record<string, unknown>[] = [];
  let clock = 1_000_000;
  const upstream: UpstreamCall = async (r) => {
    upstreamCalls.push(r);
    return opts.answer ? opts.answer(r) : { status: 200, body: completed() };
  };
  const inner = opts.model ?? echo();
  const model: NarratorModel = async (system, user) => {
    modelCalls.push({ system, user });
    return inner(system, user);
  };
  const config = { ...configFromEnv({}), ...opts.config };
  const app = createApp({
    config,
    upstream,
    authenticate: asUser,
    narrator: opts.narrator === false ? undefined : model,
    log: (l) => logs.push(l),
    now: () => clock,
  });
  return { app, upstreamCalls, modelCalls, logs, advance: (ms: number) => (clock += ms) };
}

/** `cookie: ""` sends no session cookie. */
const narrateReq = (body: unknown, cookie = "u=alice", type = "application/json") =>
  new Request("http://x/api/narrate", {
    method: "POST",
    headers: { "content-type": type, ...(cookie ? { cookie } : {}) },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

describe("POST /api/narrate", () => {
  it("is gated: no session and an unverified session get the signed-out 401, with no upstream or model call", async () => {
    const h = harness();
    for (const cookie of ["", "u=eve; v=no"]) {
      const r = await h.app.fetch(narrateReq({ inspectionId: ID, theme: "mad" }, cookie));
      expect(r.status).toBe(401);
      expect(await r.json()).toEqual({ error: "Please sign in to run an inspection." });
    }
    expect(h.upstreamCalls).toHaveLength(0);
    expect(h.modelCalls).toHaveLength(0);
  });

  it.each([
    ["not JSON", "{oops", 400],
    ["an array", "[]", 400],
    ["an unknown field (client text)", { inspectionId: ID, theme: "mad", text: "narrate this" }, 400],
    ["an unknown field (model)", { inspectionId: ID, theme: "mad", model: "x" }, 400],
    ["an unknown theme", { inspectionId: ID, theme: "academic" }, 400],
    ["no theme", { inspectionId: ID }, 400],
    ["the Professional theme", { inspectionId: ID, theme: "pro" }, 400],
    ["a malformed id", { inspectionId: "../admin", theme: "mad" }, 404],
    ["a too-short id", { inspectionId: "abc", theme: "mad" }, 404],
    ["an id that is not a string", { inspectionId: 42, theme: "mad" }, 404],
  ])("rejects %s before any upstream or model call", async (_, body, status) => {
    const h = harness();
    const r = await h.app.fetch(narrateReq(body));
    expect(r.status).toBe(status);
    expect(Object.keys((await r.json()) as object)).toEqual(["error"]);
    expect(h.upstreamCalls).toHaveLength(0);
    expect(h.modelCalls).toHaveLength(0);
  });

  it("rejects a wrong content type (415) and an oversized body (413)", async () => {
    const h = harness();
    expect(
      (await h.app.fetch(narrateReq({ inspectionId: ID, theme: "mad" }, "u=a", "text/plain"))).status,
    ).toBe(415);
    const big = JSON.stringify({ inspectionId: ID, theme: "mad", pad: "x".repeat(2000) });
    expect((await h.app.fetch(narrateReq(big))).status).toBe(413);
    expect(h.modelCalls).toHaveLength(0);
  });

  it("kill switch: QD_NARRATOR_ENABLED=false answers 503 with zero upstream and zero model calls", async () => {
    const h = harness({ config: { features: { signUp: true, google: false, narrator: false } } });
    const r = await h.app.fetch(narrateReq({ inspectionId: ID, theme: "mad" }));
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: "Narration is switched off. The original wording is shown." });
    expect(h.upstreamCalls).toHaveLength(0);
    expect(h.modelCalls).toHaveLength(0);
    const unwired = harness({ narrator: false });
    expect((await unwired.app.fetch(narrateReq({ inspectionId: ID, theme: "mad" }))).status).toBe(503);
    expect(unwired.upstreamCalls).toHaveLength(0);
  });

  it.each([
    ["ACCEPTED", 409],
    ["RUNNING", 409],
    ["FAILED", 409],
  ])("answers %s with %s and no model call", async (status, code) => {
    const h = harness({
      answer: () => ({
        status: 200,
        body: JSON.stringify({ inspectionId: ID, status, failureReason: "TIMEOUT" }),
      }),
    });
    const r = await h.app.fetch(narrateReq({ inspectionId: ID, theme: "containment" }));
    expect(r.status).toBe(code);
    expect(Object.keys((await r.json()) as object)).toEqual(["error"]);
    expect(h.modelCalls).toHaveLength(0);
  });

  it("maps an unknown inspection to 404 and an API failure to a safe 502, with no model call", async () => {
    const missing = harness({ answer: () => ({ status: 404, body: '{"error":"Inspection not found."}' }) });
    expect((await missing.app.fetch(narrateReq({ inspectionId: ID, theme: "mad" }))).status).toBe(404);
    const broken = harness({ answer: () => ({ status: 500, body: '{"error":"internal detail"}' }) });
    const r = await broken.app.fetch(narrateReq({ inspectionId: ID, theme: "mad" }));
    expect(r.status).toBe(502);
    expect(await r.text()).not.toContain("internal detail");
    expect(missing.modelCalls).toHaveLength(0);
    expect(broken.modelCalls).toHaveLength(0);
  });

  it("fetches the report itself and sends the model only the report's feedback texts", async () => {
    const h = harness();
    const r = await h.app.fetch(narrateReq({ inspectionId: ID, theme: "containment" }));
    expect(r.status).toBe(200);
    expect(h.upstreamCalls).toEqual([{ method: "GET", path: `/v1/inspections/${ID}` }]);
    expect(h.modelCalls).toHaveLength(1);
    expect(h.modelCalls[0]!.system).toBe(systemPrompt("containment"));
    expect(h.modelCalls[0]!.user).toBe(userPrompt(explanationItems(report)));
    // Never the question, its options or anything from the browser beyond id and theme.
    expect(h.modelCalls[0]!.user).not.toContain(STEM);
    expect(h.modelCalls[0]!.user).not.toContain("SECRET-OPTION");
    const body = (await r.json()) as { theme: string; items: Record<string, string>; fellBack: string[] };
    expect(body.theme).toBe("containment");
    expect(body.fellBack).toEqual([]);
    expect(body.items["review.CLARITY_AND_AMBIGUITY"]).toBe("Duty note: The stem is clear.");
    expect(Object.keys(body.items)).toEqual(explanationItems(report).map((i) => i.id));
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("serves a cache hit with zero model calls; another theme or a changed report is a new key", async () => {
    let current = completed();
    const h = harness({ answer: () => ({ status: 200, body: current }) });
    const first = await (await h.app.fetch(narrateReq({ inspectionId: ID, theme: "mad" }))).json();
    const again = await (await h.app.fetch(narrateReq({ inspectionId: ID, theme: "mad" }))).json();
    expect(again).toEqual(first);
    expect(h.modelCalls).toHaveLength(1);
    await h.app.fetch(narrateReq({ inspectionId: ID, theme: "containment" }));
    expect(h.modelCalls).toHaveLength(2);
    current = completed({ ...report, changes: [{ what: "Other change.", why: "Other reason." }] });
    await h.app.fetch(narrateReq({ inspectionId: ID, theme: "mad" }));
    expect(h.modelCalls).toHaveLength(3);
  });

  it("expires a cached narration after the TTL", async () => {
    const h = harness();
    await h.app.fetch(narrateReq({ inspectionId: ID, theme: "mad" }));
    h.advance(NARRATION_CACHE_TTL_MS - 1);
    await h.app.fetch(narrateReq({ inspectionId: ID, theme: "mad" }));
    expect(h.modelCalls).toHaveLength(1);
    h.advance(NARRATION_CACHE_TTL_MS);
    await h.app.fetch(narrateReq({ inspectionId: ID, theme: "mad" }));
    expect(h.modelCalls).toHaveLength(2);
  });

  it("makes one model call for two concurrent requests for the same key", async () => {
    const h = harness();
    const [a, b] = await Promise.all([
      h.app.fetch(narrateReq({ inspectionId: ID, theme: "mad" })),
      h.app.fetch(narrateReq({ inspectionId: ID, theme: "mad" })),
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(await a.json()).toEqual(await b.json());
    expect(h.modelCalls).toHaveLength(1);
  });

  it("limits narrations per user (429, no model call); cache hits do not count", async () => {
    const h = harness({ config: { narratesPerUserPerHour: 1 } });
    expect((await h.app.fetch(narrateReq({ inspectionId: ID, theme: "mad" }))).status).toBe(200);
    expect((await h.app.fetch(narrateReq({ inspectionId: ID, theme: "mad" }))).status).toBe(200); // hit
    const limited = await h.app.fetch(narrateReq({ inspectionId: ID2, theme: "mad" }));
    expect(limited.status).toBe(429);
    expect(Object.keys((await limited.json()) as object)).toEqual(["error"]);
    expect(h.modelCalls).toHaveLength(1);
    expect((await h.app.fetch(narrateReq({ inspectionId: ID2, theme: "mad" }, "u=bob"))).status).toBe(200);
    h.advance(60 * 60 * 1000);
    expect((await h.app.fetch(narrateReq({ inspectionId: ID2, theme: "containment" }))).status).toBe(200);
  });

  it("keeps the original wording when the model fails, hides the error and does not cache it", async () => {
    const h = harness({
      model: async () => {
        const e = new Error(`ThrottlingException detail ${SECRET}`);
        e.name = "ThrottlingException";
        throw e;
      },
    });
    const r = await h.app.fetch(narrateReq({ inspectionId: ID, theme: "mad" }));
    expect(r.status).toBe(200);
    const text = await r.text();
    expect(text).not.toContain("ThrottlingException");
    const body = JSON.parse(text) as { items: Record<string, string>; fellBack: string[] };
    const originals = explanationItems(report);
    expect(body.fellBack).toEqual(originals.map((i) => i.id));
    for (const i of originals) expect(body.items[i.id]).toBe(i.text);
    await h.app.fetch(narrateReq({ inspectionId: ID, theme: "mad" }));
    expect(h.modelCalls).toHaveLength(2);
    expect(h.logs).toContainEqual(
      expect.objectContaining({ msg: "narrate", reason: "model_error", errorClass: "ThrottlingException" }),
    );
  });

  it("falls back per item when a rewrite borrows the other theme's words", async () => {
    const h = harness({
      model: async (_s, user) => {
        const { notes } = JSON.parse(user) as { notes: { id: string; text: string }[] };
        return {
          text: JSON.stringify({
            items: notes.map((n) => ({
              id: n.id,
              text:
                n.id === "review.CLARITY_AND_AMBIGUITY"
                  ? "The specimen's stem is clear."
                  : `Behold! ${n.text}`,
            })),
          }),
        };
      },
    });
    const body = (await (await h.app.fetch(narrateReq({ inspectionId: ID, theme: "mad" }))).json()) as {
      items: Record<string, string>;
      fellBack: string[];
    };
    expect(body.fellBack).toEqual(["review.CLARITY_AND_AMBIGUITY"]);
    expect(body.items["review.CLARITY_AND_AMBIGUITY"]).toBe("The stem is clear.");
    expect(body.items["change.0.what"]).toBe("Behold! Changed the key to b.");
  });

  it("logs no content: no report text, question, prompt, output, inspection id or user id", async () => {
    const h = harness();
    await h.app.fetch(narrateReq({ inspectionId: ID, theme: "mad" }, "u=alice.secret"));
    await h.app.fetch(narrateReq({ inspectionId: ID, theme: "mad" }, "u=alice.secret"));
    const failing = harness({ model: async () => Promise.reject(new Error(SECRET)) });
    await failing.app.fetch(narrateReq({ inspectionId: ID, theme: "containment" }));
    const line = JSON.stringify([...h.logs, ...failing.logs]);
    for (const forbidden of [
      SECRET,
      STEM,
      "SECRET-OPTION",
      "Duty note",
      "stem is clear",
      ID,
      "alice.secret",
      "Never use words",
    ])
      expect(line).not.toContain(forbidden);
    expect(h.logs).toContainEqual({
      msg: "narrate",
      status: 200,
      outcome: "cache_miss",
      ms: expect.any(Number),
      items: 5,
      fellBack: 0,
      inputTokens: 11,
      outputTokens: 22,
    });
    expect(h.logs).toContainEqual(expect.objectContaining({ msg: "narrate", outcome: "cache_hit" }));
    expect(h.logs).toContainEqual(
      expect.objectContaining({ msg: "proxy", route: "/api/narrate", status: 200 }),
    );
  });
});

describe("LruCache", () => {
  it("evicts the least recently used entry when full", () => {
    const cache = new LruCache<number>(2, 1000, () => 0);
    cache.set("a", 1);
    cache.set("b", 2);
    expect(cache.get("a")).toBe(1); // a is now the most recent
    cache.set("c", 3);
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("a")).toBe(1);
    expect(cache.get("c")).toBe(3);
    expect(cache.size).toBe(2);
  });

  it("drops an entry once its TTL has passed", () => {
    let t = 0;
    const cache = new LruCache<number>(10, 100, () => t);
    cache.set("a", 1);
    t = 99;
    expect(cache.get("a")).toBe(1);
    t = 100;
    expect(cache.get("a")).toBeUndefined();
    expect(cache.size).toBe(0);
  });
});
