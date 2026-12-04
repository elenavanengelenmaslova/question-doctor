import { emptyDraft, type Draft } from "../domain/validation";

/**
 * The unsent question, kept in this browser so an ended session does not lose it (Req 4.2).
 * Design: `qd.draft` in `localStorage`, written by `useEntry` (debounced).
 *
 * The draft is stored with the id of the user who typed it and is only given back to that user:
 * if someone else signs in on the same browser, they start with an empty form. An explicit sign-out
 * clears it (Req 4.1: the session ends, nothing of the question stays behind).
 *
 * Versioned envelope `{ v, owner, draft }`. A value of another version, of the wrong shape or not
 * JSON at all is never trusted: it reads as "no draft" and is removed, so the form starts empty.
 */
export const DRAFT_STORAGE_KEY = "qd.draft";
/** 2: the exam name, code, level and style guidelines moved to the exam session (sessionStore.ts). */
export const DRAFT_VERSION = 2;

interface StoredDraft {
  v: typeof DRAFT_VERSION;
  owner: string;
  draft: Draft;
}

type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const EMPTY = JSON.stringify(emptyDraft());

export function isEmptyDraft(d: Draft): boolean {
  return JSON.stringify(d) === EMPTY;
}

/** A loose shape check: a stored value from another version or a hand edit is dropped, not trusted. */
function isDraft(v: unknown): v is Draft {
  if (!v || typeof v !== "object") return false;
  const d = v as Record<string, unknown>;
  return (
    typeof d.stem === "string" &&
    (d.format === "SINGLE_ANSWER" || d.format === "MULTIPLE_ANSWER") &&
    Array.isArray(d.options) &&
    d.options.every(
      (o) =>
        o &&
        typeof o === "object" &&
        typeof (o as Record<string, unknown>).id === "string" &&
        typeof (o as Record<string, unknown>).text === "string" &&
        typeof (o as Record<string, unknown>).isCorrect === "boolean" &&
        typeof (o as Record<string, unknown>).explanation === "string",
    ) &&
    Array.isArray(d.chunks) &&
    d.chunks.every(
      (c) =>
        c &&
        typeof c === "object" &&
        ["chunkId", "text", "source"].every((k) => typeof (c as Record<string, unknown>)[k] === "string"),
    ) &&
    typeof d.objective === "string"
  );
}

export function draftStoreOn(storage: () => DraftStorage) {
  const clear = (): void => {
    try {
      storage().removeItem(DRAFT_STORAGE_KEY);
    } catch {
      /* nothing to clear */
    }
  };
  return {
    /** The stored draft if `owner` typed it; otherwise null. */
    read(owner: string): Draft | null {
      let raw: string | null;
      try {
        raw = storage().getItem(DRAFT_STORAGE_KEY);
      } catch {
        return null;
      }
      if (!raw) return null;
      let stored: Partial<StoredDraft> | null = null;
      try {
        stored = JSON.parse(raw) as Partial<StoredDraft> | null;
      } catch {
        /* not JSON: dropped below */
      }
      const valid =
        !!stored &&
        typeof stored === "object" &&
        stored.v === DRAFT_VERSION &&
        typeof stored.owner === "string" &&
        isDraft(stored.draft);
      if (!valid) {
        clear(); // garbage or another version: never trusted, never kept
        return null;
      }
      // Another user's draft stays where it is (it is theirs); this user just does not get it.
      return stored!.owner === owner ? stored!.draft! : null;
    },
    /** Saves the draft for `owner`; an empty draft removes the entry instead. */
    save(owner: string, draft: Draft): void {
      try {
        if (isEmptyDraft(draft)) storage().removeItem(DRAFT_STORAGE_KEY);
        else
          storage().setItem(
            DRAFT_STORAGE_KEY,
            JSON.stringify({ v: DRAFT_VERSION, owner, draft } satisfies StoredDraft),
          );
      } catch {
        /* storage unavailable or full: the draft still lives in memory for this page */
      }
    },
    clear,
  };
}

export const draftStore = draftStoreOn(() => window.localStorage);
