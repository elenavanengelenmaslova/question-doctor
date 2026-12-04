import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { httpInspectionClient, type InspectionClient, type RequestError } from "./api/client";
import { fetchAppConfig, useAppConfig, type AppConfig } from "./api/config";
import type { NarrationLoader } from "./api/narrate";
import { useAuth } from "./auth/AuthContext";
import { isVerifiedReturn } from "./auth/session";
import { Gate } from "./gate/Gate";
import { InspectionProgress } from "./progress/InspectionProgress";
import { EntryForm } from "./entry/EntryForm";
import { ExamSessionChip, ExamSessionPanel } from "./entry/ExamSessionPanel";
import { Results } from "./results/Results";
import { useResultsView } from "./results/useResultsView";
import { useEntry } from "./entry/useEntry";
import { useExamSheet } from "./entry/useExamSheet";
import { TopBar } from "./shell/TopBar";
import { useInspection } from "./state/useInspection";
import { useTheme } from "./themes/ThemeContext";

/** What to do with the inspection once the same user is signed in again after a 401. */
interface AfterSignIn {
  uid: string | null;
  action: "resume" | "reset";
}

/**
 * One application. The inspection state (useInspection) and the draft live here, above every
 * themed component, so switching themes re-renders the same data and never calls the API.
 *
 * Session handling (Req 4):
 * - Sign out (top bar) ends the session, stops any polling and clears the draft and the remembered
 *   inspection, so nothing of the question stays in this browser.
 * - A 401 from the proxy while signed in means the session ended: back to the Gate with a plain
 *   message, polling stopped, the draft kept (memory and `qd.draft`). After the same user signs in
 *   again the draft is there and a running inspection is polled again. A second 401 straight after
 *   signing in again (no successful API call in between) does not bounce to the Gate again; the
 *   request error stays on screen with its "Sign in again" button.
 */
export function App({
  client,
  loadConfig,
  loadNarration,
}: {
  client?: InspectionClient;
  /** Reads /api/config for the Gate and the narrator flag; tests pass a stable stub. */
  loadConfig?: () => Promise<AppConfig>;
  /** The /api/narrate call; tests pass a stub. */
  loadNarration?: NarrationLoader;
}) {
  const api = useMemo(() => client ?? httpInspectionClient(), [client]);
  // The narrator flag (Req 10.7): null while loading and false when unreadable, so no narration.
  const config = useAppConfig(loadConfig ?? fetchAppConfig);
  const auth = useAuth();
  const { L } = useTheme();
  // Opened from the verification link: read once, then drop `verified=1` from the address bar so a
  // reload or a shared URL does not repeat "Email confirmed". A session, if any, opens the exam screen.
  const [verifiedReturn] = useState(() => isVerifiedReturn());
  useEffect(() => {
    if (!verifiedReturn) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("verified");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, [verifiedReturn]);

  // The draft belongs to the user who typed it (useEntry): a (different) user signing in gets theirs
  // from the browser or an empty form; the same user coming back after a 401 keeps it in memory.
  const uid = auth.status === "signed-in" ? (auth.user?.id ?? null) : null;
  const entry = useEntry({ owner: uid, messages: L });
  const discardEntry = entry.discard;
  const sheet = useExamSheet();

  const initialId = useMemo(() => new URLSearchParams(window.location.search).get("inspection"), []);
  const { state, start, resume, reset } = useInspection({ client: api, initialId });

  const afterSignIn = useRef<AfterSignIn | null>(null);
  const handled401 = useRef<RequestError | undefined>(undefined);
  const expiredStreak = useRef(0);

  const backToGate = useCallback(() => {
    afterSignIn.current = { uid, action: state.inspectionId ? "resume" : "reset" };
    void auth.sessionExpired();
  }, [auth, uid, state.inspectionId]);

  // A 401 while signed in: the session ended. Each error is handled once.
  useEffect(() => {
    const e = state.error;
    if (state.phase !== "request-error" || !e || e.status !== 401 || handled401.current === e) return;
    handled401.current = e;
    if (auth.status !== "signed-in" || expiredStreak.current > 0) return;
    expiredStreak.current = 1;
    backToGate();
  }, [state.phase, state.error, auth.status, backToGate]);

  // A successful API answer ends the 401 streak: a new status object (a status read succeeded) or a
  // new inspection id (a start was accepted). Resuming the same id after signing in is neither.
  const seen = useRef<{ status?: object; id?: string }>({});
  useEffect(() => {
    const before = seen.current;
    const statusRead = state.status !== undefined && state.status !== before.status;
    const accepted = state.inspectionId !== undefined && state.inspectionId !== before.id;
    if (statusRead || accepted) expiredStreak.current = 0;
    seen.current = { status: state.status, id: state.inspectionId };
  }, [state.status, state.inspectionId]);

  // Signed in again after a 401: the same user continues where they were; anyone else starts clean.
  useEffect(() => {
    if (!uid) return;
    const pending = afterSignIn.current;
    afterSignIn.current = null;
    if (!pending) return;
    if (pending.uid === uid && pending.action === "resume") resume();
    else reset();
  }, [uid, resume, reset]);

  const signOut = useCallback(() => {
    afterSignIn.current = null;
    expiredStreak.current = 0;
    discardEntry();
    reset();
    void auth.signOut();
  }, [auth, reset, discardEntry]);

  // "Next question" (Req 9.4): the question and the remembered inspection go, the exam session stays
  // (useEntry.clear keeps it, in memory and in `qd.examSession`). The first field gets the focus
  // once the form is back on screen.
  const focusStem = useRef(false);
  const clearEntry = entry.clear;
  const nextQuestion = useCallback(() => {
    clearEntry();
    reset();
    focusStem.current = true;
  }, [clearEntry, reset]);

  const busy = state.phase === "submitting" || state.phase === "polling";
  // Results only once the run is COMPLETED; a FAILED run is shown by InspectionProgress.
  const resultsView = useResultsView(state.phase === "completed" ? state.status : undefined);
  const showForm = state.phase === "idle" || (state.phase === "request-error" && !state.inspectionId);
  useEffect(() => {
    if (!showForm || !focusStem.current) return;
    focusStem.current = false;
    document.getElementById("field-stem")?.focus();
  }, [showForm]);

  // Signed out: the Gate is the whole screen (no top bar), as in the prototypes.
  if (auth.status === "signed-out")
    return (
      <Gate
        verifiedReturn={verifiedReturn}
        sessionEnded={auth.ended?.reason === "expired"}
        initialEmail={auth.ended?.email}
        loadConfig={loadConfig}
      />
    );

  return (
    <div className="app">
      <TopBar user={auth.status === "signed-in" ? auth.user : null} onSignOut={signOut} />

      <main>
        {auth.status === "checking" && <p className="muted">{L.checkingSignIn}</p>}
        {auth.status === "signed-in" && (
          <>
            {showForm && (
              <div className="entry-layout">
                <EntryForm
                  disabled={busy}
                  entry={entry}
                  sessionChip={<ExamSessionChip entry={entry} sheet={sheet} />}
                  onSessionError={sheet.show}
                  onSubmit={(r) =>
                    void start(r).then((accepted) => {
                      if (accepted) entry.sent();
                    })
                  }
                />
                <ExamSessionPanel entry={entry} sheet={sheet} />
              </div>
            )}
            <InspectionProgress state={state} onResume={resume} onReset={reset} onSignIn={backToGate} />
            <Results
              key={state.inspectionId ?? ""}
              view={resultsView}
              onNext={nextQuestion}
              narrator={config?.narrator === true}
              onSessionExpired={backToGate}
              loadNarration={loadNarration}
            />
          </>
        )}
      </main>

      <footer className="app-footer muted">
        <p>{L.footer}</p>
      </footer>
    </div>
  );
}
