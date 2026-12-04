import { createHash } from "node:crypto";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { Authenticate } from "./auth.js";
import type { NarratorModel } from "./bedrockComplete.js";
import type { ProxyConfig } from "./config.js";
import { LruCache } from "./lruCache.js";
import {
  explanationItems,
  narrate,
  type NarrationItem,
  type NarrationResult,
  type NarratorTheme,
} from "./narrator.js";
import { WindowCounter } from "./rateLimit.js";
import type { UpstreamCall } from "./signer.js";

/**
 * The frontend's only server code: a thin proxy in front of the IAM-only QuestionDoctor API.
 * 1. The caller must have a live Amplify backend session (else 401, no upstream call).
 * 2. Per-user rate limits (else 429, no upstream call).
 * 3. The request is SigV4-signed with the server's IAM credentials and forwarded.
 * It never changes the question content, never adds AI parameters, never computes or rewrites a
 * verdict, and passes the API's status code and JSON body through unchanged, so an inspection that
 * FAILED (HTTP 200) and a request that failed (HTTP 4xx/5xx) stay distinct end to end.
 */
/** Inspection ids are base64url strings; anything else never reaches the API. */
const INSPECTION_ID = /^[A-Za-z0-9_-]{1,64}$/;
/** Largest valid inspection body is ~420 KB (20 chunks x 20,000 chars plus the question). */
const MAX_BODY_BYTES = 512 * 1024;
/** The backend's Inspection_Id format (InspectionIdGenerator.FORMAT): what /api/narrate accepts. */
const NARRATE_INSPECTION_ID = /^[A-Za-z0-9_-]{22,64}$/;
/** `{"inspectionId":"<64 chars>","theme":"containment"}` is under 120 bytes. */
const MAX_NARRATE_BODY_BYTES = 1024;
/** Narrations kept per server instance, and for how long (completed reports do not change). */
export const NARRATION_CACHE_ENTRIES = 200;
export const NARRATION_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const NARRATED_THEMES: readonly string[] = ["containment", "mad"] satisfies NarratorTheme[];

export interface AppDeps {
  config: ProxyConfig;
  upstream: UpstreamCall | undefined;
  authenticate: Authenticate | undefined;
  /** The narrator's model port (Bedrock in the deployed server, a fake in tests). */
  narrator?: NarratorModel;
  log?: (line: Record<string, unknown>) => void;
  /** Clock for the narration cache TTL; injectable for tests. */
  now?: () => number;
}

/** Explanation items with string text only: the report comes from the API but its shape is not trusted. */
function narratableItems(report: unknown): NarrationItem[] {
  return explanationItems(report as Parameters<typeof explanationItems>[0]).filter(
    (i): i is NarrationItem => typeof i.text === "string" && i.text.trim() !== "",
  );
}

const defaultLog = (line: Record<string, unknown>) => console.log(JSON.stringify(line));

/** Bumped by hand when diagnosing a deployment, so /api/health shows which proxy build is live. */
export const PROXY_VERSION = "2026-12-03.4";

/** Which kind of credentials the default provider chain will find (names only, never values). */
function credentialKind(): string {
  const env = process.env;
  if (env.AWS_ACCESS_KEY_ID) return env.AWS_SESSION_TOKEN ? "env-temporary" : "env-long-lived";
  if (env.AWS_CONTAINER_CREDENTIALS_FULL_URI || env.AWS_CONTAINER_CREDENTIALS_RELATIVE_URI)
    return "container";
  if (env.AWS_WEB_IDENTITY_TOKEN_FILE) return "web-identity";
  return "none-found";
}

function error(c: Context, status: 400 | 401 | 404 | 409 | 413 | 415 | 429 | 502 | 503, message: string) {
  c.header("cache-control", "no-store");
  return c.json({ error: message }, status);
}

export function createApp({
  config,
  upstream,
  authenticate,
  narrator,
  log = defaultLog,
  now = Date.now,
}: AppDeps): Hono {
  const app = new Hono<{ Variables: { userId: string; diag: string } }>();
  const startsPerUser = new WindowCounter(config.startsPerUserPerHour, 60 * 60 * 1000);
  const startsPerInstance = new WindowCounter(config.startsPerInstancePerHour, 60 * 60 * 1000);
  const readsPerUser = new WindowCounter(config.readsPerUserPerMinute, 60 * 1000);
  const narratesPerUser = new WindowCounter(config.narratesPerUserPerHour, 60 * 60 * 1000, now);
  const narrations = new LruCache<NarrationResult>(NARRATION_CACHE_ENTRIES, NARRATION_CACHE_TTL_MS, now);
  /** One model call per key at a time: a second request for the same key waits for the first. */
  const inFlight = new Map<string, Promise<{ result: NarrationResult; modelError?: string }>>();

  app.use("/api/*", async (c, next) => {
    const started = Date.now();
    await next();
    // Content-free access log: method, route template, status, latency. Never bodies, headers or ids.
    log({
      msg: "proxy",
      method: c.req.method,
      route: c.req.routePath,
      status: c.res.status,
      ms: Date.now() - started,
    });
  });

  app.get("/api/health", (c) => {
    c.header("cache-control", "no-store");
    return c.json({
      status: "ok",
      apiConfigured: Boolean(upstream),
      authConfigured: Boolean(authenticate),
      proxyVersion: PROXY_VERSION,
    });
  });

  // Public feature flags for the Gate (Requirements 2.9, 3.1–3.2): exactly three booleans, read
  // from the environment at startup. No session needed (the Gate shows before sign-in), and nothing
  // here depends on the caller. `no-store` so a flag changed by a redeploy shows at once and no
  // shared cache keeps an old answer; the payload is tiny, so not caching costs nothing.
  app.get("/api/config", (c) => {
    c.header("cache-control", "no-store");
    const { signUp, google, narrator } = config.features;
    return c.json({ signUp, google, narrator });
  });

  // Gate for every signed-in route: configured, then signed in with a verified email. Registered on
  // the exact routes so it runs once per request. Every route except /api/health and /api/config
  // must be registered here (/api/inspections*, /api/narrate, /api/diag).
  // An unverified session gets the same 401 as no session (Requirement 2.8), so the proxy reveals
  // nothing about the account; the client already learned "not verified" from the sign-in itself.
  const gate = async (
    c: Context<{ Variables: { userId: string; diag: string } }>,
    next: () => Promise<void>,
  ) => {
    if (!upstream || !authenticate) return error(c, 503, "Inspections are not available on this deployment.");
    const caller = await authenticate(c.req.raw.headers);
    if (!caller || caller.emailVerified !== true)
      return error(c, 401, "Please sign in to run an inspection.");
    c.set("userId", caller.userId);
    await next();
  };
  app.use("/api/inspections", gate);
  app.use("/api/inspections/:inspectionId", gate);

  async function pass(c: Context, call: () => Promise<{ status: number; body: string; errorType?: string }>) {
    try {
      const { status, body, errorType } = await call();
      if (errorType) c.set("diag", `upstream ${status} ${errorType}`);
      c.header("cache-control", "no-store");
      c.header("content-type", "application/json");
      return c.body(body, status as 200);
    } catch (e) {
      // The error class name only (e.g. CredentialsProviderError, TimeoutError): no message, no content.
      c.set("diag", `upstream unreachable ${e instanceof Error ? e.name : typeof e}`);
      return error(c, 502, "The inspection service could not be reached.");
    }
  }

  app.post(
    "/api/inspections",
    bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => error(c, 413, "The request body is too large.") }),
    async (c) => {
      const type = c.req.header("content-type") ?? "";
      if (!type.toLowerCase().startsWith("application/json")) {
        return error(c, 415, "Content-Type must be application/json.");
      }
      if (!startsPerUser.tryHit(c.get("userId")) || !startsPerInstance.tryHit("instance")) {
        return error(
          c,
          429,
          "You have started the maximum number of inspections for now. Please try again later.",
        );
      }
      const body = await c.req.text();
      return pass(c, () => upstream!({ method: "POST", path: "/v1/inspections", body }));
    },
  );

  app.get("/api/inspections/:inspectionId", async (c) => {
    const id = c.req.param("inspectionId");
    if (!INSPECTION_ID.test(id)) return error(c, 404, "Inspection not found.");
    if (!readsPerUser.tryHit(c.get("userId")))
      return error(c, 429, "Too many status requests. Please slow down.");
    return pass(c, () => upstream!({ method: "GET", path: `/v1/inspections/${encodeURIComponent(id)}` }));
  });

  // The theme narrator (Requirement 10). The browser sends only { inspectionId, theme }; the server
  // fetches the report itself, so no feedback text, prompt, model or parameter comes from the
  // client. Order: gate (401) → kill switch (503, zero upstream and model calls) → body (400/404)
  // → read limit (429) → report (404/409/502) → cache (hit: zero model calls) → narration limit
  // (429, only on a miss) → one model call per key. A model failure keeps the original wording
  // (200, every id in `fellBack`) and is not cached, so a later request may succeed.
  app.use("/api/narrate", gate);
  app.post(
    "/api/narrate",
    bodyLimit({
      maxSize: MAX_NARRATE_BODY_BYTES,
      onError: (c) => error(c, 413, "The request body is too large."),
    }),
    async (c) => {
      const started = now();
      // Content-free: outcome, counts, error class, token counts. Never ids, texts, prompts or output.
      const note = (status: number, outcome: string, extra: Record<string, unknown> = {}) =>
        log({ msg: "narrate", status, outcome, ms: now() - started, ...extra });

      if (!config.features.narrator || !narrator) {
        note(503, "disabled");
        return error(c, 503, "Narration is switched off. The original wording is shown.");
      }
      if (!(c.req.header("content-type") ?? "").toLowerCase().startsWith("application/json")) {
        return error(c, 415, "Content-Type must be application/json.");
      }
      let body: unknown;
      try {
        body = JSON.parse(await c.req.text());
      } catch {
        return error(c, 400, "The request body must be JSON.");
      }
      if (typeof body !== "object" || body === null || Array.isArray(body)) {
        return error(c, 400, "The request body must be a JSON object.");
      }
      const fields = body as Record<string, unknown>;
      if (Object.keys(fields).some((k) => k !== "inspectionId" && k !== "theme")) {
        return error(c, 400, "Only inspectionId and theme may be sent.");
      }
      const { inspectionId, theme } = fields;
      if (theme === "pro")
        return error(c, 400, "The Professional theme shows the original wording and is not narrated.");
      if (typeof theme !== "string" || !NARRATED_THEMES.includes(theme)) {
        return error(c, 400, "theme must be containment or mad.");
      }
      if (typeof inspectionId !== "string" || !NARRATE_INSPECTION_ID.test(inspectionId)) {
        return error(c, 404, "Inspection not found.");
      }
      const userId = c.get("userId");
      if (!readsPerUser.tryHit(userId)) return error(c, 429, "Too many requests. Please slow down.");

      let fetched: { status: number; body: string; errorType?: string };
      try {
        fetched = await upstream!({
          method: "GET",
          path: `/v1/inspections/${encodeURIComponent(inspectionId)}`,
        });
      } catch (e) {
        note(502, "upstream_unreachable", { errorClass: e instanceof Error ? e.name : typeof e });
        return error(c, 502, "The inspection service could not be reached.");
      }
      if (fetched.status === 404) return error(c, 404, "Inspection not found.");
      if (fetched.status !== 200) {
        note(502, "upstream_error", { upstreamStatus: fetched.status });
        return error(c, 502, "The inspection service could not be reached.");
      }
      let state: { status?: unknown; report?: unknown };
      try {
        state = JSON.parse(fetched.body) as typeof state;
      } catch {
        note(502, "upstream_unreadable");
        return error(c, 502, "The inspection service could not be reached.");
      }
      if (state.status === "FAILED") {
        note(409, "failed");
        return error(c, 409, "This inspection failed, so there is nothing to narrate.");
      }
      if (state.status !== "COMPLETED" || typeof state.report !== "object" || state.report === null) {
        note(409, "not_ready");
        return error(c, 409, "The inspection is not ready to narrate yet.");
      }

      let items: NarrationItem[];
      try {
        items = narratableItems(state.report);
      } catch {
        note(502, "upstream_unreadable");
        return error(c, 502, "The inspection service could not be reached.");
      }
      const t = theme as NarratorTheme;
      // The report's hash is part of the key, so a cached narration is only ever served for the
      // exact report it was made from. Inspection ids are unguessable and every signed-in caller
      // already reads reports by id through this proxy, so sharing by key reveals nothing new.
      const reportHash = createHash("sha256").update(fetched.body).digest("hex").slice(0, 32);
      const key = `${inspectionId}:${t}:${reportHash}`;
      c.header("cache-control", "no-store");
      if (items.length === 0) {
        note(200, "empty", { items: 0 });
        return c.json({ theme: t, items: {}, fellBack: [] } satisfies NarrationResult);
      }
      const hit = narrations.get(key);
      if (hit) {
        note(200, "cache_hit", { items: Object.keys(hit.items).length, fellBack: hit.fellBack.length });
        return c.json(hit);
      }
      let pending = inFlight.get(key);
      const shared = Boolean(pending);
      if (!pending) {
        if (!narratesPerUser.tryHit(userId)) {
          note(429, "limited");
          return error(
            c,
            429,
            "Too many narrations for now. The original wording is shown; please try again later.",
          );
        }
        const model = narrator;
        pending = (async () => {
          let modelError: string | undefined;
          let usage: { inputTokens?: number; outputTokens?: number } = {};
          const result = await narrate(t, items, async (system, user) => {
            try {
              const answer = await model(system, user);
              usage = { inputTokens: answer.inputTokens, outputTokens: answer.outputTokens };
              return answer.text;
            } catch (e) {
              modelError = e instanceof Error ? e.name : typeof e;
              throw e;
            }
          });
          const all = Object.keys(result.items).length;
          const reason = modelError
            ? "model_error"
            : result.fellBack.length === all
              ? "invalid_output"
              : result.fellBack.length > 0
                ? "invalid_items"
                : undefined;
          // Cache only a narration the model actually produced; a total fallback may succeed later.
          if (!modelError && result.fellBack.length < all) narrations.set(key, result);
          note(200, "cache_miss", {
            items: all,
            fellBack: result.fellBack.length,
            ...(reason ? { reason } : {}),
            ...(modelError ? { errorClass: modelError } : {}),
            ...usage,
          });
          return { result, modelError };
        })().finally(() => inFlight.delete(key));
        inFlight.set(key, pending);
      }
      const { result } = await pending;
      if (shared)
        note(200, "shared", { items: Object.keys(result.items).length, fellBack: result.fellBack.length });
      return c.json(result);
    },
  );

  // Signed-in diagnostic: what the API answers for a fixed unknown id (a free 404 when healthy).
  // Returns only status codes, error types and the credential kind; never keys, ids or content.
  app.use("/api/diag", gate);
  app.get("/api/diag", async (c) => {
    c.header("cache-control", "no-store");
    try {
      const r = await upstream!({ method: "GET", path: "/v1/inspections/diagnosticProbeUnknownIdxxxxxxxx" });
      return c.json({
        upstreamStatus: r.status,
        errorType: r.errorType ?? null,
        credentialKind: credentialKind(),
        invokerRole: Boolean(config.invokerRoleArn),
        proxyVersion: PROXY_VERSION,
      });
    } catch (e) {
      return c.json({
        upstreamStatus: null,
        errorClass: e instanceof Error ? e.name : typeof e,
        credentialKind: credentialKind(),
        proxyVersion: PROXY_VERSION,
      });
    }
  });

  app.all("/api/*", (c) => error(c, 404, "Not found."));

  // Last resort: a safe JSON 500 and a content-free log line (error class and the failing step only).
  app.onError((err, c) => {
    const frame = (err.stack ?? "")
      .split("\n")
      .find((l) => l.includes("/server/") || l.includes("node_modules/"));
    log({
      msg: "unhandled",
      errorClass: err.name,
      at: frame
        ?.trim()
        .replace(/\(.*node_modules\//, "(")
        .slice(0, 160),
    });
    c.header("cache-control", "no-store");
    return c.json({ error: "The proxy had an internal error." }, 500);
  });
  return app as unknown as Hono;
}
