import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import type { InspectionClient } from "../src/api/client";
import { AuthProvider } from "../src/auth/AuthContext";
import { failure, type AuthService } from "../src/auth/session";
import type { InspectionStatusResponse } from "../src/domain/types";
import { ThemeProvider } from "../src/themes/ThemeContext";
import { LEXICON, type ThemeId } from "../src/themes/lexicon";
import repaired from "./fixtures/repaired.json";
import unresolved from "./fixtures/unresolved.json";
import reviewOnly from "./fixtures/review-only.json";
import failed from "./fixtures/failed.json";

export const fixtures = {
  repaired: repaired as unknown as InspectionStatusResponse,
  unresolved: unresolved as unknown as InspectionStatusResponse,
  reviewOnly: reviewOnly as unknown as InspectionStatusResponse,
  failed: failed as unknown as InspectionStatusResponse,
};

export const signedInAuth: AuthService = {
  backendAvailable: false,
  current: async () => ({ id: "user-1", email: "demo@example.test" }),
  signInWithPassword: async () => ({ ok: true }),
  signUpWithPassword: async () => ({ ok: true }),
  resendVerification: async () => ({ ok: true }),
  signInWithGoogle: async () => failure("googleNotConfigured"),
  signOut: async () => {},
};

export function signedOutAuth(onSignIn?: (email: string, password: string) => void): AuthService {
  let signedIn = false;
  return {
    backendAvailable: true,
    current: async () => (signedIn ? { id: "user-2", email: "demo@example.test" } : null),
    signInWithPassword: async (email, password) => {
      onSignIn?.(email, password);
      if (password !== "right") return failure("wrongCredentials");
      signedIn = true;
      return { ok: true };
    },
    signUpWithPassword: async () => ({ ok: true }),
    resendVerification: async () => ({ ok: true }),
    signInWithGoogle: async () => failure("googleNotConfigured"),
    signOut: async () => {
      signedIn = false;
    },
  };
}

/** A scripted client: start() answers 202, get() returns the given responses in order (last repeats). */
export function scriptedClient(
  responses: InspectionStatusResponse[],
  id = responses.at(-1)?.inspectionId ?? "insp-1",
) {
  const calls = { start: 0, get: 0 };
  const client: InspectionClient = {
    start: async () => {
      calls.start++;
      return { inspectionId: id, status: "ACCEPTED" };
    },
    get: async () => {
      const r = responses[Math.min(calls.get, responses.length - 1)]!;
      calls.get++;
      return r;
    },
  };
  return { client, calls };
}

export function renderWith(
  ui: ReactElement,
  { auth = signedInAuth, theme }: { auth?: AuthService; theme?: ThemeId } = {},
) {
  return render(
    <ThemeProvider initial={theme}>
      <AuthProvider service={auth}>{ui}</AuthProvider>
    </ThemeProvider>,
  );
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The question field's label in any theme (each theme words it differently). */
export const QUESTION_LABEL = new RegExp(
  `^(${(Object.keys(LEXICON) as ThemeId[]).map((t) => escapeRe(LEXICON[t].questionLabel)).join("|")})$`,
);

/** The accessible name of an answer's correct-answer tick in `theme` ("CORRECT: answer A"). */
export function markName(theme: ThemeId = "containment"): RegExp {
  return new RegExp(`^${escapeRe(LEXICON[theme].correct)}: answer [A-J]$`);
}
