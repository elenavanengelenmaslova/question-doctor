import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { createApp } from "./app.js";
import { amplifySessionAuth, type Authenticate } from "./auth.js";
import { bedrockModel } from "./bedrockComplete.js";
import { configFromEnv } from "./config.js";
import { plainUpstream, signedUpstream } from "./signer.js";

/**
 * Local runner, never deployed (the Amplify entrypoint is server/index.ts). The same proxy, plus
 * the built SPA from dist/ when STATIC_DIR is set.
 *
 * Auth: with AMPLIFY_BACKEND_URL/KEY set it verifies real Amplify sessions, as deployed. For the
 * Playwright integration suite only, QD_LOCAL_TEST_AUTH=1 accepts the cookie `qd-test-user=<id>`
 * instead, so the browser tests need no Docker backend. That switch exists only in this file, and
 * it refuses to start when QD_API_BASE_URL points at a real AWS endpoint.
 */
const config = configFromEnv();
const isLoopback = (url: string) => /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(url);
const upstream = config.apiBaseUrl
  ? isLoopback(config.apiBaseUrl)
    ? plainUpstream(config.apiBaseUrl, config.upstreamTimeoutMs)
    : signedUpstream(config.apiBaseUrl, config.apiRegion, config.upstreamTimeoutMs)
  : undefined;

let authenticate: Authenticate | undefined;
if (process.env.QD_LOCAL_TEST_AUTH === "1") {
  if (!config.apiBaseUrl || !isLoopback(config.apiBaseUrl)) {
    console.error("QD_LOCAL_TEST_AUTH is only allowed against a local mock upstream.");
    process.exit(1);
  }
  // The local test auth in src/auth/session.ts sets this cookie only after its own verified check
  // (an unverified local sign-up is refused with `notVerified`), so a cookie here stands for a
  // verified user, as a real session does once the backend has verified the address.
  authenticate = async (headers) => {
    const match = /(?:^|;\s*)qd-test-user=([A-Za-z0-9_-]{1,64})/.exec(headers.get("cookie") ?? "");
    return match ? { userId: match[1]!, emailVerified: true } : null;
  };
} else if (config.backendUrl && config.backendPublishableKey) {
  authenticate = amplifySessionAuth(config.backendUrl, config.backendPublishableKey);
}

// Narrator: real Bedrock only when proxying a real API (developer credentials, as for the API).
// Against the loopback mock there is no model, so /api/narrate answers 503 and the UI keeps the
// original wording; a mock narrator for the browser tests is wired with those tests.
const narrator =
  config.features.narrator && config.apiBaseUrl && !isLoopback(config.apiBaseUrl)
    ? bedrockModel(config.narratorRegion, config.narratorTimeoutMs)
    : undefined;

const root = new Hono();
root.route("/", createApp({ config, upstream, authenticate, narrator }));
const staticDir = process.env.STATIC_DIR;
if (staticDir) {
  root.use("/*", serveStatic({ root: staticDir }));
  root.get("*", serveStatic({ root: staticDir, path: "index.html" }));
}

const port = Number(process.env.PORT ?? 8787);
serve({ fetch: root.fetch, hostname: "127.0.0.1", port });
console.log(JSON.stringify({ msg: "local proxy listening", port, static: Boolean(staticDir) }));
