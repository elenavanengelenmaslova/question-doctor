/** The themes the narrator speaks for. Professional is never narrated (Req 10.6). */
export type NarratedTheme = "containment" | "mad";
export const NARRATED_THEMES: readonly string[] = ["containment", "mad"];
export const isNarratedTheme = (theme: string): theme is NarratedTheme => NARRATED_THEMES.includes(theme);

/** POST /api/narrate 200 body (server/narrator.ts `NarrationResult`). */
export interface NarrationBody {
  theme: NarratedTheme;
  items: Record<string, string>;
  /** Ids whose narration failed validation; the server sent their original wording. */
  fellBack: string[];
}

/**
 * The outcome of one narrate request, already sorted into what the UI does with it:
 * - `ok`: narrated texts by narrator item id, with every `fellBack` id removed (those keep the
 *   original wording, which the view model already holds);
 * - `unauthorized`: 401, the session ended (back to the Gate, like any other /api call);
 * - `limited`: 429; `unavailable`: anything else (409 not ready, 503 switched off, 404, 5xx,
 *   network, unreadable body). Both keep the original wording.
 */
export type NarrationOutcome =
  | { kind: "ok"; items: Record<string, string> }
  | { kind: "unauthorized" }
  | { kind: "limited" }
  | { kind: "unavailable" };

export type NarrationLoader = (
  inspectionId: string,
  theme: NarratedTheme,
  signal: AbortSignal,
) => Promise<NarrationOutcome>;

/** Keeps only string texts for ids the server did not mark as fallen back. */
export function narratedItems(body: unknown): Record<string, string> | undefined {
  if (!body || typeof body !== "object") return undefined;
  const { items, fellBack } = body as Partial<Record<keyof NarrationBody, unknown>>;
  if (!items || typeof items !== "object" || Array.isArray(items)) return undefined;
  const fell = new Set(Array.isArray(fellBack) ? fellBack.filter((x) => typeof x === "string") : []);
  const out: Record<string, string> = {};
  for (const [id, text] of Object.entries(items as Record<string, unknown>))
    if (!fell.has(id) && typeof text === "string" && text.trim()) out[id] = text;
  return out;
}

/**
 * How long the browser waits for one narration (open check C1, spec 09 design). Longer than the
 * server's own bound on the route (server/config.ts NARRATE_ROUTE_BUDGET_MS, 50 s: report GET plus
 * the model call), so the server's answer, including its original-wording fallback, always gets
 * through; shorter than the platform's 60 s cut-off, so the UI never sits waiting for its 502.
 */
export const NARRATION_CLIENT_TIMEOUT_MS = 55000;

/**
 * Asks the same-origin proxy to narrate one completed inspection. Only the id and the theme are
 * sent; the server reads the report itself (Req 10.2). Throws only an AbortError when the caller
 * aborts; running past `timeoutMs` gives `unavailable`, so the original wording stays.
 */
export function httpNarrationLoader(
  base = "/api",
  fetchImpl: typeof fetch = fetch,
  timeoutMs = NARRATION_CLIENT_TIMEOUT_MS,
): NarrationLoader {
  return async (inspectionId, theme, signal) => {
    // One signal for the request and the body read: the caller's abort or our own timeout.
    const request = new AbortController();
    const onAbort = () => request.abort(signal.reason);
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(
      () => request.abort(new DOMException("Narration timed out", "TimeoutError")),
      timeoutMs,
    );
    try {
      let response: Response;
      try {
        response = await fetchImpl(`${base}/narrate`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ inspectionId, theme }),
          credentials: "same-origin",
          cache: "no-store",
          signal: request.signal,
        });
      } catch (e) {
        if (signal.aborted) throw e;
        return { kind: "unavailable" };
      }
      if (response.status === 401 || response.status === 403) return { kind: "unauthorized" };
      if (response.status === 429) return { kind: "limited" };
      if (response.status !== 200) return { kind: "unavailable" };
      let body: unknown;
      try {
        body = await response.json();
      } catch (e) {
        if (signal.aborted) throw e;
        return { kind: "unavailable" };
      }
      const items = narratedItems(body);
      return items ? { kind: "ok", items } : { kind: "unavailable" };
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
    }
  };
}
