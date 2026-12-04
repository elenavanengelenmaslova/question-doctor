import { useEffect, useState } from "react";
import type { InspectionState } from "../state/useInspection";
import { fill } from "../themes/lexicon";
import { useTheme } from "../themes/ThemeContext";
import { ProgressVisual } from "./ProgressVisual";
import { announcement, progressView } from "./progressView";
import "./progress.css";

interface Props {
  state: InspectionState;
  onResume: () => void;
  onReset: () => void;
  onSignIn: () => void;
}

/**
 * Progress per theme (task 4.1, Req 9.1) on the shared polling hook: one component, the theme's
 * picture from ProgressVisual, every word from `L`. Stages come from the reported status only
 * (progressView.ts); elapsed time is labelled as elapsed and is the only clock shown.
 *
 * Accessibility: the polite live region is always mounted and its text changes only when the
 * status does (not on every poll or second); the current stage is visible text with its state
 * read out; nothing here moves focus; motion stops under reduced motion.
 *
 * The request-error, "Sign in again", "Check again" and time-out paths are unchanged from spec 08
 * and task 1.8; the App decides what a 401 does.
 */
export function InspectionProgress({ state, onResume, onReset, onSignIn }: Props) {
  const { L, theme } = useTheme();
  const [now, setNow] = useState(() => Date.now());
  const view = progressView(state, L);
  useEffect(() => {
    if (!view.active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [view.active]);

  const live = (
    <p className="sr-only" role="status" aria-live="polite" data-testid="progress-live">
      {state.phase === "idle" ? "" : announcement(view, L)}
    </p>
  );
  // Same element position in every phase, so the region is never remounted (a new region would
  // swallow the first announcement).
  if (state.phase === "idle")
    return (
      <>
        {live}
        {null}
      </>
    );

  const elapsed = state.startedAt ? Math.max(0, Math.round((now - state.startedAt) / 1000)) : 0;
  const finished = view.stage === "completed" || view.stage === "failed";
  const stages = [L.stageDone, L.stageRunning];

  return (
    <>
      {live}
      <section
        className="panel progress"
        aria-labelledby="progress-title"
        aria-busy={view.active}
        data-stage={view.stage}
        data-compact={finished ? "true" : "false"}
        data-testid="progress"
      >
        {!finished && view.stage !== "unsent" && (
          <ProgressVisual theme={theme} stage={view.stage} moving={view.active} />
        )}
        <div className="progress-head">
          <h2 id="progress-title">{L.progressTitle}</h2>
          {state.phase !== "submitting" && (
            <button type="button" className="button-small" onClick={onReset} disabled={view.active}>
              {L.again}
            </button>
          )}
        </div>

        <p className="progress-line">
          <span>
            {L.kvStatus} <code data-testid="inspection-status">{view.statusText}</code>
          </span>
          {state.startedAt !== undefined && view.active && (
            <span data-testid="progress-elapsed">
              {L.kvElapsed} {fill(L.elapsedSeconds, { n: elapsed })}
            </span>
          )}
          {state.inspectionId && (
            <span>
              {L.progressRef}{" "}
              <code className="progress-id" data-testid="inspection-id">
                {state.inspectionId}
              </code>
            </span>
          )}
          {state.status?.stopReason && (
            <span>
              {L.kvStopReason} <code>{state.status.stopReason}</code>
            </span>
          )}
        </p>

        <ol className="stages" aria-label={L.stagesLabel}>
          {stages.map((label, i) => (
            <li key={label} className="stage" data-state={view.marks[i]} data-testid={`stage-${i}`}>
              {label}
              <span className="sr-only">, {L.stageState[view.marks[i]!]}</span>
            </li>
          ))}
        </ol>
        {!finished && <p className="progress-note">{L.stagesNote}</p>}

        {state.phase === "inspection-failed" && (
          <div className="alert alert-inspection-failed" role="alert" data-testid="inspection-failed">
            <h3>{L.failedTitle}</h3>
            <p>
              {L.failedBody} {L.failureReason[state.status?.failureReason ?? "unknown"]}
            </p>
            <p className="muted">
              {L.failedReported} <code>{state.status?.failureReason ?? L.failedNone}</code>.{" "}
              {L.failedNoVerdict}
            </p>
          </div>
        )}

        {state.phase === "request-error" && state.error && (
          <div className="alert alert-request-error" role="alert" data-testid="request-error">
            <h3>{L.requestFailed}</h3>
            <p>
              {state.error.message}{" "}
              {state.error.status ? (
                <span className="muted">{fill(L.httpStatus, { status: state.error.status })}</span>
              ) : null}
            </p>
            {state.inspectionId && state.error.kind !== "not-found" && (
              <p className="muted">{L.mayStillRun}</p>
            )}
            <div className="button-row">
              {state.error.kind === "unauthorized" ? (
                <button type="button" onClick={onSignIn}>
                  {L.signInAgain}
                </button>
              ) : (
                state.inspectionId &&
                state.error.kind !== "not-found" && (
                  <button type="button" onClick={onResume}>
                    {L.checkAgain}
                  </button>
                )
              )}
            </div>
          </div>
        )}

        {state.phase === "timed-out" && (
          <div className="alert alert-info" role="alert" data-testid="timed-out">
            <p>{L.timedOut}</p>
            <button type="button" onClick={onResume}>
              {L.keepWaiting}
            </button>
          </div>
        )}
      </section>
    </>
  );
}
