import { useEffect, useRef, useState } from "react";
import {
  httpNarrationLoader,
  isNarratedTheme,
  type NarrationLoader,
  type NarrationOutcome,
} from "../api/narrate";
import type { ThemeId } from "../themes/lexicon";

/**
 * What the narrator bar shows and which texts it swaps in (Req 10.6–10.7).
 * - `off`: no narration for this screen (Professional, narrator flag off or unknown, no report);
 *   no bar, original wording, and no request was made.
 * - `loading`: the request is out; the original wording is shown meanwhile.
 * - `ready`: `items` holds the narrated texts by narrator item id (fallen-back ids are absent).
 * - `limited` / `unavailable`: the original wording, with a plain note.
 */
export type NarrationState =
  | { status: "off" }
  | { status: "loading" }
  | { status: "ready"; items: Readonly<Record<string, string>> }
  | { status: "limited" }
  | { status: "unavailable" };

const OFF: NarrationState = { status: "off" };
const LOADING: NarrationState = { status: "loading" };

const defaultLoader = httpNarrationLoader();

function stateOf(outcome: Exclude<NarrationOutcome, { kind: "unauthorized" }>): NarrationState {
  if (outcome.kind === "limited") return { status: "limited" };
  if (outcome.kind === "unavailable") return { status: "unavailable" };
  // every item fell back (for example the model failed): nothing was narrated, say so plainly
  return Object.keys(outcome.items).length > 0
    ? { status: "ready", items: outcome.items }
    : { status: "unavailable" };
}

/**
 * Narration for one completed inspection in the current theme.
 *
 * A request is made only when `enabled` (narrator flag true and a COMPLETED report on screen), the
 * theme is Containment Lab or Mad Scientist, and this (inspection, theme) has no outcome yet. So
 * Professional never sends one, switching back to a voice already fetched is instant, and each
 * voice is asked for once per results screen (the server caches too). A change of theme or
 * inspection aborts the request in flight and ignores its answer. A 401 calls `onUnauthorized`
 * (back to the Gate, draft kept) and is not cached, so signing in again retries.
 */
export function useNarration({
  inspectionId,
  theme,
  enabled,
  onUnauthorized,
  load = defaultLoader,
}: {
  inspectionId: string | undefined;
  theme: ThemeId;
  enabled: boolean;
  onUnauthorized?: () => void;
  load?: NarrationLoader;
}): NarrationState {
  // Outcomes by `${inspectionId}:${theme}`, for the life of this results screen.
  const [cache, setCache] = useState<ReadonlyMap<string, NarrationState>>(() => new Map());
  const unauthorized = useRef(onUnauthorized);
  useEffect(() => {
    unauthorized.current = onUnauthorized;
  }, [onUnauthorized]);

  const active = enabled && !!inspectionId && isNarratedTheme(theme);
  const key = active ? `${inspectionId}:${theme}` : undefined;
  const known = key !== undefined && cache.has(key);

  useEffect(() => {
    if (!key || known || !inspectionId || !isNarratedTheme(theme)) return;
    const controller = new AbortController();
    const settle = (state: NarrationState) => setCache((prev) => new Map(prev).set(key, state));
    load(inspectionId, theme, controller.signal).then(
      (outcome) => {
        if (controller.signal.aborted) return;
        if (outcome.kind === "unauthorized") unauthorized.current?.();
        else settle(stateOf(outcome));
      },
      () => {
        if (!controller.signal.aborted) settle({ status: "unavailable" });
      },
    );
    return () => controller.abort();
  }, [key, known, inspectionId, theme, load]);

  if (!key) return OFF;
  return cache.get(key) ?? LOADING;
}
