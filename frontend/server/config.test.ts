// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  AMPLIFY_FUNCTION_TIMEOUT_MS,
  boolFrom,
  configFromEnv,
  DEFAULT_NARRATOR_TIMEOUT_MS,
  NARRATE_ROUTE_BUDGET_MS,
  narratorTimeoutWithin,
} from "./config.js";

describe("feature flags from the environment", () => {
  it("defaults when unset: sign-up on, Google off, narrator on", () => {
    expect(configFromEnv({}).features).toEqual({ signUp: true, google: false, narrator: true });
  });

  it.each([
    ["QD_SIGNUP_ENABLED", "signUp"],
    ["QD_GOOGLE_ENABLED", "google"],
    ["QD_NARRATOR_ENABLED", "narrator"],
  ] as const)("%s switches %s on and off", (name, key) => {
    expect(configFromEnv({ [name]: "true" }).features[key]).toBe(true);
    expect(configFromEnv({ [name]: "false" }).features[key]).toBe(false);
  });

  it("accepts any case and surrounding spaces", () => {
    expect(configFromEnv({ QD_GOOGLE_ENABLED: " TRUE " }).features.google).toBe(true);
    expect(configFromEnv({ QD_SIGNUP_ENABLED: "False\n" }).features.signUp).toBe(false);
  });

  it.each(["", " ", "1", "0", "yes", "no", "on", "off", "truee", "enabled"])(
    "treats %j as unset and keeps each default",
    (value) => {
      expect(
        configFromEnv({ QD_SIGNUP_ENABLED: value, QD_GOOGLE_ENABLED: value, QD_NARRATOR_ENABLED: value })
          .features,
      ).toEqual({ signUp: true, google: false, narrator: true });
    },
  );

  it("boolFrom returns the fallback for undefined", () => {
    expect(boolFrom(undefined, true)).toBe(true);
    expect(boolFrom(undefined, false)).toBe(false);
  });
});

describe("narrate route time budget (open check C1)", () => {
  it("defaults: 15 s report GET + 25 s model call, inside the 50 s budget and the 60 s platform limit", () => {
    const c = configFromEnv({});
    expect(c.upstreamTimeoutMs).toBe(15000);
    expect(c.narratorTimeoutMs).toBe(DEFAULT_NARRATOR_TIMEOUT_MS);
    expect(c.upstreamTimeoutMs + c.narratorTimeoutMs).toBeLessThanOrEqual(NARRATE_ROUTE_BUDGET_MS);
    expect(NARRATE_ROUTE_BUDGET_MS).toBeLessThan(AMPLIFY_FUNCTION_TIMEOUT_MS);
  });

  it("lowers a narrator timeout that would push the route past the budget", () => {
    expect(configFromEnv({ QD_NARRATOR_TIMEOUT_MS: "60000" }).narratorTimeoutMs).toBe(35000);
    expect(
      configFromEnv({ QD_NARRATOR_TIMEOUT_MS: "40000", QD_UPSTREAM_TIMEOUT_MS: "20000" }).narratorTimeoutMs,
    ).toBe(30000);
  });

  it("keeps a smaller configured value, and never goes below 5 s", () => {
    expect(configFromEnv({ QD_NARRATOR_TIMEOUT_MS: "10000" }).narratorTimeoutMs).toBe(10000);
    expect(narratorTimeoutWithin(25000, 48000)).toBe(5000);
  });
});
