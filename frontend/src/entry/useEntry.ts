import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { InspectionRequest, RequestFormat } from "../domain/types";
import {
  emptyDraft,
  errorsOfStep,
  LIMITS,
  nextOptionId,
  validateDraft,
  type Draft,
  type DraftChunk,
  type DraftOption,
  type EntryStep,
  type FieldErrors,
  type ValidationMessages,
} from "../domain/validation";
import { draftStore as defaultStore } from "./draftStore";
import {
  choosePreset,
  emptySession,
  validateSession,
  type ExamSession,
  type SessionMessages,
} from "./examSession";
import { sessionStore as defaultSessionStore } from "./sessionStore";
import { toRequest } from "./toRequest";

/** How long typing must pause before the draft is written to `localStorage`. */
export const DRAFT_SAVE_DELAY_MS = 400;

type DraftStore = Pick<typeof defaultStore, "read" | "save" | "clear">;
type SessionStore = Pick<typeof defaultSessionStore, "read" | "save" | "clear">;

export interface UseEntryOptions {
  /** The signed-in user's id; null while signed out or checking. The draft belongs to this user. */
  owner: string | null;
  /** The active theme's lexicon (validation messages). */
  messages: ValidationMessages & SessionMessages;
  store?: DraftStore;
  sessionStore?: SessionStore;
  saveDelayMs?: number;
}

interface EntryState {
  /** Whose draft this is; kept while signed out so the same user gets it back after a 401. */
  owner: string | null;
  draft: Draft;
  /** The exam session (Req 8.3): set once, kept after a sent question (Req 9.4). */
  session: ExamSession;
  step: EntryStep;
  /** Steps the user tried to leave (Next) or submit: only their errors are shown (prototypes). */
  attempted: Record<EntryStep, boolean>;
}

const NOT_ATTEMPTED: Record<EntryStep, boolean> = { 1: false, 2: false };

function fresh(
  owner: string | null,
  draft: Draft = emptyDraft(),
  session: ExamSession = emptySession(),
): EntryState {
  return { owner, draft, session, step: 1, attempted: NOT_ATTEMPTED };
}

/** The first free caller id `note-1`, `note-2`, … (design: reference notes → `note-n`). */
function nextNoteId(chunks: DraftChunk[]): string {
  const used = new Set(chunks.map((c) => c.chunkId.trim()));
  let n = 1;
  while (used.has(`note-${n}`)) n++;
  return `note-${n}`;
}

/**
 * The question entry (Req 8.1–8.2): two steps (1 question + format, 2 answers + extras), validation
 * with the API's limits, and the draft kept in this browser.
 *
 * - Step 1 cannot be left while its fields are invalid; a submit validates everything.
 * - Errors of a step show only after the user tried to leave or submit it, then follow the typing.
 * - The draft is saved to `qd.draft` for its owner, debounced; flushed at once on submit, when the
 *   page is hidden or the hook unmounts. A different user signing in gets their own draft or an
 *   empty form; the same user coming back after a 401 keeps the draft and the step (Req 4.2).
 * - A restored draft (reload) opens at step 1.
 * - The exam session lives beside the draft (`qd.examSession`, same owner rules and save timing).
 *   A sent question clears the draft and keeps the session; "Clear" and a sample load touch only
 *   the question; sign-out removes both.
 */
export function useEntry({
  owner,
  messages,
  store = defaultStore,
  sessionStore = defaultSessionStore,
  saveDelayMs = DRAFT_SAVE_DELAY_MS,
}: UseEntryOptions) {
  const [state, setState] = useState<EntryState>(() => fresh(null));

  // A (different) user signed in: take theirs from the browser, or start empty.
  if (owner && owner !== state.owner) {
    setState(fresh(owner, store.read(owner) ?? emptyDraft(), sessionStore.read(owner) ?? emptySession()));
  }

  // Debounced save. `pending` is the latest unsaved draft and session, written at once by flush().
  const pending = useRef<{ owner: string; draft: Draft; session: ExamSession } | null>(null);
  const flush = useCallback(() => {
    const p = pending.current;
    pending.current = null;
    if (!p) return;
    store.save(p.owner, p.draft);
    sessionStore.save(p.owner, p.session);
  }, [store, sessionStore]);
  useEffect(() => {
    if (!state.owner) return;
    // Another user's unsaved typing is written for them before this user's draft takes over.
    if (pending.current && pending.current.owner !== state.owner) flush();
    pending.current = { owner: state.owner, draft: state.draft, session: state.session };
    const timer = setTimeout(flush, saveDelayMs);
    return () => clearTimeout(timer);
  }, [state.owner, state.draft, state.session, saveDelayMs, flush]);
  useEffect(() => {
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [flush]);

  /** Sign-out: nothing of the question or the session stays, in memory or in the browser (Req 4.1). Stable. */
  const discard = useCallback(() => {
    pending.current = null;
    store.clear();
    sessionStore.clear();
    setState(fresh(null));
  }, [store, sessionStore]);

  const { draft, session, step, attempted } = state;
  const sessionErrors = useMemo(() => validateSession(session, messages), [session, messages]);
  // Session errors count with step 2 (stepOfField): that is where the question is sent.
  const errors = useMemo(
    () => ({ ...validateDraft(draft, messages), ...sessionErrors }),
    [draft, messages, sessionErrors],
  );
  const step1 = useMemo(() => errorsOfStep(errors, 1), [errors]);
  const step2 = useMemo(() => errorsOfStep(errors, 2), [errors]);
  const shown: FieldErrors = useMemo(
    () => ({ ...(attempted[1] ? step1 : {}), ...(attempted[2] ? step2 : {}) }),
    [attempted, step1, step2],
  );

  const edit = (change: (d: Draft) => Draft) => setState((s) => ({ ...s, draft: change(s.draft) }));
  const editSession = (change: (x: ExamSession) => ExamSession) =>
    setState((s) => ({ ...s, session: change(s.session) }));
  const editOption = (i: number, patch: Partial<DraftOption>) =>
    edit((d) => {
      let options = d.options.map((o, j) => (j === i ? { ...o, ...patch } : o));
      if (patch.isCorrect && d.format === "SINGLE_ANSWER") {
        options = options.map((o, j) => ({ ...o, isCorrect: j === i }));
      }
      return { ...d, options };
    });

  return {
    draft,
    step,
    /** Errors to show now: those of the steps the user tried to leave or submit. */
    errors: shown,
    /** Every current error, shown or not. */
    allErrors: errors,
    session,
    /** The session panel's errors, always shown: they only appear when a limit is passed. */
    sessionErrors,
    updateSession: (patch: Partial<ExamSession>) => editSession((x) => ({ ...x, ...patch })),
    /** A preset fills name, code and level (the level stays editable); "Other…" keeps typed values. */
    choosePreset: (preset: ExamSession["preset"]) => editSession((x) => choosePreset(x, preset)),
    stepValid: { 1: Object.keys(step1).length === 0, 2: Object.keys(step2).length === 0 } as Record<
      EntryStep,
      boolean
    >,
    canSubmit: Object.keys(errors).length === 0,

    update: (patch: Partial<Draft>) => edit((d) => ({ ...d, ...patch })),
    /** Switching to single answer keeps only the first ticked answer (prototypes). */
    setFormat: (format: RequestFormat) =>
      edit((d) => {
        if (format === d.format) return d;
        let seen = false;
        const options =
          format === "SINGLE_ANSWER"
            ? d.options.map((o) => {
                const keep = o.isCorrect && !seen;
                if (o.isCorrect) seen = true;
                return { ...o, isCorrect: keep };
              })
            : d.options;
        return { ...d, format, options };
      }),
    updateOption: editOption,
    addOption: () =>
      edit((d) =>
        d.options.length >= LIMITS.optionsMax
          ? d
          : {
              ...d,
              options: [
                ...d.options,
                { id: nextOptionId(d.options), text: "", isCorrect: false, explanation: "" },
              ],
            },
      ),
    removeOption: (i: number) =>
      edit((d) =>
        d.options.length <= LIMITS.optionsMin ? d : { ...d, options: d.options.filter((_, j) => j !== i) },
      ),
    updateChunk: (i: number, patch: Partial<DraftChunk>) =>
      edit((d) => ({ ...d, chunks: d.chunks.map((c, j) => (j === i ? { ...c, ...patch } : c)) })),
    addChunk: () =>
      edit((d) =>
        d.chunks.length >= LIMITS.chunksMax
          ? d
          : { ...d, chunks: [...d.chunks, { chunkId: nextNoteId(d.chunks), text: "", source: "" }] },
      ),
    removeChunk: (i: number) => edit((d) => ({ ...d, chunks: d.chunks.filter((_, j) => j !== i) })),

    /** Replaces the draft (a sample question); the step stays, errors are hidden again. */
    load: (next: Draft) =>
      setState((s) => ({ ...s, draft: structuredClone(next), attempted: NOT_ATTEMPTED })),
    /** Empties the question and goes back to step 1; the exam session stays. */
    clear: () => setState((s) => fresh(s.owner, emptyDraft(), s.session)),

    /** Leaves step 1 if it is valid; otherwise shows its errors. Returns whether it moved. */
    next: (): boolean => {
      if (step !== 1) return false;
      const ok = Object.keys(step1).length === 0;
      setState((s) => ({ ...s, step: ok ? 2 : 1, attempted: { ...s.attempted, 1: true } }));
      return ok;
    },
    back: () => setState((s) => ({ ...s, step: 1 })),
    /**
     * Validates everything. Valid: the request to send. Invalid: null, errors shown, and step 1 if
     * that is where an error is. The draft is saved at once, so a 401 that follows cannot lose it.
     */
    submit: (): InspectionRequest | null => {
      flush();
      const ok = Object.keys(errors).length === 0;
      const firstStep: EntryStep = Object.keys(step1).length > 0 ? 1 : 2;
      setState((s) => ({ ...s, step: ok ? s.step : firstStep, attempted: { 1: true, 2: true } }));
      return ok ? toRequest(draft, session) : null;
    },
    /** The API accepted the question: clear it (here and stored), keep the exam session (Req 9.4). */
    sent: () => {
      pending.current = null;
      if (state.owner) {
        // at once: the sent question leaves the browser now
        store.save(state.owner, emptyDraft());
        sessionStore.save(state.owner, session);
      }
      setState((s) => fresh(s.owner, emptyDraft(), s.session));
    },
    discard,
  };
}

export type Entry = ReturnType<typeof useEntry>;
