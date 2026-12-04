import { useEffect, useState } from "react";

/** The public feature flags from GET /api/config (server/config.ts `FeatureFlags`). */
export interface AppConfig {
  signUp: boolean;
  google: boolean;
  narrator: boolean;
}

/**
 * Used when /api/config cannot be read (network error, non-200, unreadable body). Fail closed:
 * offer only plain sign-in, which always works. A hidden "Create an account" or Google button is a
 * smaller harm than one that leads into a broken flow, and without the narrator the results show
 * the original wording, which is always correct.
 */
export const CONFIG_FALLBACK: AppConfig = Object.freeze({ signUp: false, google: false, narrator: false });

/** Reads the flags. Never throws: any failure gives CONFIG_FALLBACK; a key that is not `true` is off. */
export async function fetchAppConfig(
  base = "/api",
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<AppConfig> {
  try {
    const response = await fetchImpl(`${base}/config`, {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal,
    });
    if (response.status !== 200) return CONFIG_FALLBACK;
    const body: unknown = await response.json();
    if (!body || typeof body !== "object") return CONFIG_FALLBACK;
    const flags = body as Record<string, unknown>;
    return {
      signUp: flags.signUp === true,
      google: flags.google === true,
      narrator: flags.narrator === true,
    };
  } catch {
    return CONFIG_FALLBACK;
  }
}

/** The flags for components; `null` while loading, so the Gate never flashes a button it then hides. */
export function useAppConfig(load: () => Promise<AppConfig> = fetchAppConfig): AppConfig | null {
  const [config, setConfig] = useState<AppConfig | null>(null);
  useEffect(() => {
    let live = true;
    void load().then((c) => {
      if (live) setConfig(c);
    });
    return () => {
      live = false;
    };
  }, [load]);
  return config;
}
