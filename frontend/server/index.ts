import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { amplifySessionAuth } from "./auth.js";
import { bedrockModel } from "./bedrockComplete.js";
import { configFromEnv } from "./config.js";
import { signedUpstream } from "./signer.js";

// Amplify Gen 3 entrypoint (Node.js adapter, route /api). The launcher sets HOST and PORT.
// There is deliberately no test or bypass switch here: the deployed server always verifies the
// Amplify session and always signs with the environment role's credentials.
const config = configFromEnv();
const upstream = config.apiBaseUrl
  ? signedUpstream(config.apiBaseUrl, config.apiRegion, config.upstreamTimeoutMs, config.invokerRoleArn)
  : undefined;
const authenticate =
  config.backendUrl && config.backendPublishableKey
    ? amplifySessionAuth(config.backendUrl, config.backendPublishableKey)
    : undefined;

// The narrator's Bedrock client is built only when the kill switch is on; with
// QD_NARRATOR_ENABLED=false nothing here can reach Bedrock.
const narrator = config.features.narrator
  ? bedrockModel(config.narratorRegion, config.narratorTimeoutMs)
  : undefined;

serve({
  fetch: createApp({ config, upstream, authenticate, narrator }).fetch,
  hostname: process.env.HOST ?? "127.0.0.1",
  port: Number(process.env.PORT ?? 8787),
});
