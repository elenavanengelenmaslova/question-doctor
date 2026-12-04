import { emptySession, isExamSession, type ExamSession } from "./examSession";

/**
 * The exam session, kept in this browser so it is set once (Req 8.3; design: `qd.examSession`, the
 * key the prototypes use). Same rules as the draft (draftStore.ts): stored with the id of the user
 * who set it and only given back to that user; an explicit sign-out clears it; a value of another
 * version or shape reads as "no session" and is removed.
 *
 * Kept apart from `qd.draft` because it outlives a sent question (Req 9.4), while the draft does not.
 */
export const SESSION_STORAGE_KEY = "qd.examSession";
export const SESSION_VERSION = 1;

interface StoredSession {
  v: typeof SESSION_VERSION;
  owner: string;
  session: ExamSession;
}

type SessionStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const EMPTY = JSON.stringify(emptySession());

export function isEmptySession(s: ExamSession): boolean {
  return JSON.stringify(s) === EMPTY;
}

export function sessionStoreOn(storage: () => SessionStorage) {
  const clear = (): void => {
    try {
      storage().removeItem(SESSION_STORAGE_KEY);
    } catch {
      /* nothing to clear */
    }
  };
  return {
    /** The stored session if `owner` set it; otherwise null. */
    read(owner: string): ExamSession | null {
      let raw: string | null;
      try {
        raw = storage().getItem(SESSION_STORAGE_KEY);
      } catch {
        return null;
      }
      if (!raw) return null;
      let stored: Partial<StoredSession> | null = null;
      try {
        stored = JSON.parse(raw) as Partial<StoredSession> | null;
      } catch {
        /* not JSON: dropped below */
      }
      const valid =
        !!stored &&
        typeof stored === "object" &&
        stored.v === SESSION_VERSION &&
        typeof stored.owner === "string" &&
        isExamSession(stored.session);
      if (!valid) {
        clear();
        return null;
      }
      return stored!.owner === owner ? stored!.session! : null;
    },
    /** Saves the session for `owner`; an empty session removes the entry instead. */
    save(owner: string, session: ExamSession): void {
      try {
        if (isEmptySession(session)) storage().removeItem(SESSION_STORAGE_KEY);
        else
          storage().setItem(
            SESSION_STORAGE_KEY,
            JSON.stringify({ v: SESSION_VERSION, owner, session } satisfies StoredSession),
          );
      } catch {
        /* storage unavailable or full: the session still lives in memory for this page */
      }
    },
    clear,
  };
}

export const sessionStore = sessionStoreOn(() => window.localStorage);
