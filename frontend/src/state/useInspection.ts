import { useCallback, useEffect, useReducer, useRef } from "react";
import { RequestError, type InspectionClient } from "../api/client";
import type { InspectionRequest, InspectionStatus, InspectionStatusResponse } from "../domain/types";

/**
 * The inspection lifecycle, shared by every theme. Themes only render this state; switching a
 * theme never touches it, so it never restarts, refetches or changes a verdict.
 *
 * Phases:
 *  idle → submitting → polling (ACCEPTED/RUNNING) → completed | inspection-failed
 *  any network/HTTP problem → request-error (the inspection may still be running server-side)
 *  client-side wait exceeded → timed-out (polling stopped; the user can resume)
 */
export type Phase =
  "idle" | "submitting" | "polling" | "completed" | "inspection-failed" | "request-error" | "timed-out";

export interface InspectionState {
  phase: Phase;
  inspectionId?: string;
  status?: InspectionStatusResponse;
  /**
   * The status the start call's 202 reported (always ACCEPTED), until the first status read. Kept
   * apart from `status` so a start is never mistaken for a status read. Absent after a resume.
   */
  acceptedStatus?: InspectionStatus;
  error?: RequestError;
  startedAt?: number;
  polls: number;
  /** Consecutive transient status-request failures, retried automatically before surfacing. */
  retries: number;
}

type Action =
  | { type: "submit" }
  | { type: "accepted"; id: string; at: number; status: InspectionStatus }
  | { type: "resume"; id: string; at: number }
  | { type: "status"; status: InspectionStatusResponse }
  | { type: "error"; error: RequestError }
  | { type: "retry" }
  | { type: "timeout" }
  | { type: "reset" };

function reducer(state: InspectionState, action: Action): InspectionState {
  switch (action.type) {
    case "submit":
      return { phase: "submitting", polls: 0, retries: 0 };
    case "accepted":
    case "resume":
      return {
        phase: "polling",
        inspectionId: action.id,
        startedAt: action.at,
        polls: 0,
        retries: 0,
        status: state.status?.inspectionId === action.id ? state.status : undefined,
        acceptedStatus: action.type === "accepted" ? action.status : undefined,
      };
    case "status": {
      const s = action.status;
      const phase: Phase =
        s.status === "COMPLETED" ? "completed" : s.status === "FAILED" ? "inspection-failed" : "polling";
      return { ...state, phase, status: s, error: undefined, polls: state.polls + 1, retries: 0 };
    }
    case "error":
      return { ...state, phase: "request-error", error: action.error };
    case "retry":
      return { ...state, retries: state.retries + 1 };
    case "timeout":
      return { ...state, phase: "timed-out" };
    case "reset":
      return { phase: "idle", polls: 0, retries: 0 };
  }
}

export const STORAGE_KEY = "questiondoctor.inspectionId";
/** Poll delays: 1 s, 2 s, 3 s, then every 4 s. */
export function pollDelay(poll: number): number {
  return [1000, 2000, 3000][poll] ?? 4000;
}
/** The harness stops a run after 240 s; the client waits longer before giving up on polling. */
export const CLIENT_TIMEOUT_MS = 6 * 60 * 1000;
/** Transient status failures (network, 429, 5xx) retried before the user sees a request error. */
export const MAX_TRANSIENT_RETRIES = 3;

export interface UseInspectionOptions {
  client: InspectionClient;
  now?: () => number;
  storage?: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  /** Initial id from the URL (`?inspection=`), which wins over storage. */
  initialId?: string | null;
}

export function useInspection({
  client,
  now = Date.now,
  storage = window.localStorage,
  initialId,
}: UseInspectionOptions) {
  const [state, dispatch] = useReducer(reducer, { phase: "idle", polls: 0, retries: 0 });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inFlight = useRef<AbortController | undefined>(undefined);

  const remember = useCallback(
    (id: string | undefined) => {
      try {
        if (id) storage.setItem(STORAGE_KEY, id);
        else storage.removeItem(STORAGE_KEY);
      } catch {
        /* storage unavailable: restore after reload is best effort */
      }
      const url = new URL(window.location.href);
      if (id) url.searchParams.set("inspection", id);
      else url.searchParams.delete("inspection");
      window.history.replaceState(null, "", url);
    },
    [storage],
  );

  // Restore after reload: URL first, then the last id this browser started.
  useEffect(() => {
    let id = initialId ?? null;
    if (!id) {
      try {
        id = storage.getItem(STORAGE_KEY);
      } catch {
        id = null;
      }
    }
    if (id) dispatch({ type: "resume", id, at: now() });
    // Run once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Polling loop: one request in flight, back-off delays, paused while the tab is hidden.
  useEffect(() => {
    if (state.phase !== "polling" || !state.inspectionId) return;
    const id = state.inspectionId;
    const tick = async () => {
      if (document.visibilityState === "hidden") {
        timer.current = setTimeout(tick, 1000);
        return;
      }
      if (state.startedAt !== undefined && now() - state.startedAt > CLIENT_TIMEOUT_MS) {
        dispatch({ type: "timeout" });
        return;
      }
      const controller = new AbortController();
      inFlight.current = controller;
      try {
        const status = await client.get(id, controller.signal);
        dispatch({ type: "status", status });
      } catch (e) {
        if (controller.signal.aborted) return;
        const err =
          e instanceof RequestError ? e : new RequestError("network", 0, "The status request failed.");
        const transient = err.kind === "network" || err.kind === "rate-limited" || err.kind === "server";
        if (transient && state.retries < MAX_TRANSIENT_RETRIES) {
          dispatch({ type: "retry" });
          return;
        }
        if (err.kind === "not-found") remember(undefined);
        dispatch({ type: "error", error: err });
      }
    };
    const delay =
      state.retries > 0 ? 2000 * state.retries : state.polls === 0 ? 0 : pollDelay(state.polls - 1);
    timer.current = setTimeout(tick, delay);
    return () => {
      clearTimeout(timer.current);
      inFlight.current?.abort();
    };
  }, [state.phase, state.inspectionId, state.polls, state.retries, state.startedAt, client, now, remember]);

  /** Starts an inspection. Resolves true when the API accepted it (202), false on any request error. */
  const start = useCallback(
    async (request: InspectionRequest): Promise<boolean> => {
      dispatch({ type: "submit" });
      try {
        const accepted = await client.start(request);
        remember(accepted.inspectionId);
        dispatch({ type: "accepted", id: accepted.inspectionId, at: now(), status: accepted.status });
        return true;
      } catch (e) {
        dispatch({
          type: "error",
          error: e instanceof RequestError ? e : new RequestError("network", 0, "The request failed."),
        });
        return false;
      }
    },
    [client, now, remember],
  );

  /** Resume polling after a request error or a client timeout. */
  const resume = useCallback(() => {
    if (state.inspectionId) dispatch({ type: "resume", id: state.inspectionId, at: now() });
  }, [state.inspectionId, now]);

  const reset = useCallback(() => {
    remember(undefined);
    dispatch({ type: "reset" });
  }, [remember]);

  return { state, start, resume, reset };
}
