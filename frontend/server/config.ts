/**
 * Server-side configuration of the signing proxy. Read once from the environment; nothing here is
 * sent to the browser except the three `features` booleans (GET /api/config). In Amplify Gen 3 the QD_* values are set with `aws amplifygen3 var set`, and
 * AMPLIFY_BACKEND_URL / AMPLIFY_BACKEND_PUBLISHABLE_KEY are injected for an app with a backend.
 */
export interface ProxyConfig {
  /** Base URL of the QuestionDoctor REST API stage, e.g. https://<id>.execute-api.<region>.amazonaws.com/prod */
  apiBaseUrl: string | undefined;
  /** Region used in the SigV4 credential scope. */
  apiRegion: string;
  /** Optional role the proxy assumes to sign API calls (it allows only execute-api:Invoke). */
  invokerRoleArn: string | undefined;
  /** Amplify backend URL and publishable key, for verifying the caller's session. */
  backendUrl: string | undefined;
  backendPublishableKey: string | undefined;
  /** Inspection starts allowed per signed-in user per hour (best effort, per server instance). */
  startsPerUserPerHour: number;
  /** Inspection starts allowed per server instance per hour, across all users. */
  startsPerInstancePerHour: number;
  /** Status reads allowed per user per minute. */
  readsPerUserPerMinute: number;
  /** Upstream request timeout in milliseconds. */
  upstreamTimeoutMs: number;
  /** Narrations (Bedrock calls; cache hits do not count) allowed per signed-in user per hour. */
  narratesPerUserPerHour: number;
  /** Region of the narrator's Bedrock client. The model is the server-owned Nova Pro EU profile. */
  narratorRegion: string;
  /**
   * Whole-call bound on one narrator model call (all retries included), in milliseconds. Kept
   * within NARRATE_ROUTE_BUDGET_MS together with upstreamTimeoutMs (open check C1).
   */
  narratorTimeoutMs: number;
  /** Public feature flags served by GET /api/config (booleans only, no secrets). */
  features: FeatureFlags;
}

/**
 * What the Gate and the results may offer. Variables (set per environment with
 * `aws amplifygen3 var set <NAME> true|false`; they take effect on the next deployment):
 * - QD_SIGNUP_ENABLED   (default true)  show "Create an account". This flag only hides the UI;
 *   amplify.jsonc is what opens or closes sign-up on the backend. Today sign-up is open there
 *   (`backend.auth.emailAndPassword` has no `disableSignUp`, and `requireEmailVerification` is
 *   true). To close sign-up, do both: add `"disableSignUp": true` back to amplify.jsonc and set
 *   this flag to false. Never set it to false alone and call sign-up closed.
 * - QD_GOOGLE_ENABLED   (default false) show "Sign in with Google". Set to true only once
 *   `socialProviders.google` and its BACKEND secret are deployed for that environment.
 * - QD_NARRATOR_ENABLED (default true)  narrate feedback in the theme's voice (/api/narrate).
 */
export interface FeatureFlags {
  signUp: boolean;
  google: boolean;
  narrator: boolean;
}

/**
 * Strict boolean parsing: after trimming, only "true" or "false" (any case) count. Anything else,
 * including "1", "yes", "" and an unset variable, gives the documented default, so a typo never
 * flips a flag the other way by accident.
 */
export function boolFrom(value: string | undefined, fallback: boolean): boolean {
  const v = value?.trim().toLowerCase();
  if (v === "true") return true;
  if (v === "false") return false;
  return fallback;
}

/**
 * Open check C1 (spec 09 design). Amplify Gen 3 cuts a server request off at 60 s (a 502; the
 * server code keeps running). /api/narrate does, in sequence: the session check, one report GET
 * (bounded by upstreamTimeoutMs) and one narrator model call (bounded by narratorTimeoutMs, the
 * one retry included). The two bounded steps together must stay inside NARRATE_ROUTE_BUDGET_MS,
 * which leaves 10 s of the platform limit for the session check, credentials and a cold start.
 */
export const AMPLIFY_FUNCTION_TIMEOUT_MS = 60000;
export const NARRATE_ROUTE_BUDGET_MS = 50000;
export const DEFAULT_NARRATOR_TIMEOUT_MS = 25000;
const MIN_NARRATOR_TIMEOUT_MS = 5000;

/**
 * The narrator timeout actually used: the configured value, lowered if needed so the report GET
 * and the model call together fit NARRATE_ROUTE_BUDGET_MS (never below MIN_NARRATOR_TIMEOUT_MS).
 * So a mistyped QD_NARRATOR_TIMEOUT_MS cannot push the route past the platform's cut-off.
 */
export function narratorTimeoutWithin(configuredMs: number, upstreamTimeoutMs: number): number {
  const room = Math.max(MIN_NARRATOR_TIMEOUT_MS, NARRATE_ROUTE_BUDGET_MS - upstreamTimeoutMs);
  return Math.min(configuredMs, room);
}

function intFrom(value: string | undefined, fallback: number): number {
  const parsed = value === undefined ? Number.NaN : Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function trimmed(value: string | undefined): string | undefined {
  const t = value?.trim();
  return t ? t.replace(/\/+$/, "") : undefined;
}

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): ProxyConfig {
  const upstreamTimeoutMs = intFrom(env.QD_UPSTREAM_TIMEOUT_MS, 15000);
  return {
    apiBaseUrl: trimmed(env.QD_API_BASE_URL),
    apiRegion: env.QD_API_REGION?.trim() || "eu-west-1",
    invokerRoleArn: env.QD_INVOKER_ROLE_ARN?.trim() || undefined,
    backendUrl: trimmed(env.AMPLIFY_BACKEND_URL),
    backendPublishableKey: env.AMPLIFY_BACKEND_PUBLISHABLE_KEY?.trim() || undefined,
    startsPerUserPerHour: intFrom(env.QD_STARTS_PER_USER_PER_HOUR, 50),
    startsPerInstancePerHour: intFrom(env.QD_STARTS_PER_INSTANCE_PER_HOUR, 1000),
    readsPerUserPerMinute: intFrom(env.QD_READS_PER_USER_PER_MINUTE, 60),
    upstreamTimeoutMs,
    narratesPerUserPerHour: intFrom(env.QD_NARRATES_PER_USER_PER_HOUR, 30),
    narratorRegion: env.QD_NARRATOR_REGION?.trim() || "eu-west-1",
    narratorTimeoutMs: narratorTimeoutWithin(
      intFrom(env.QD_NARRATOR_TIMEOUT_MS, DEFAULT_NARRATOR_TIMEOUT_MS),
      upstreamTimeoutMs,
    ),
    features: {
      signUp: boolFrom(env.QD_SIGNUP_ENABLED, true),
      google: boolFrom(env.QD_GOOGLE_ENABLED, false),
      narrator: boolFrom(env.QD_NARRATOR_ENABLED, true),
    },
  };
}
