import type { InspectionState } from "../state/useInspection";
import { fill, type Lexicon } from "../themes/lexicon";

/**
 * Where the inspection stands, read only from what the backend reported (Req 9.1). The API reports
 * ACCEPTED, RUNNING, COMPLETED or FAILED and nothing finer, so no stage inside the agent's run is
 * claimed and no percentage is shown.
 *
 * | Stage       | When                                                    | Received | Run     |
 * |-------------|---------------------------------------------------------|----------|---------|
 * | `sending`   | the start request is in flight                          | active   | pending |
 * | `unsent`    | the start request failed (no inspection id)             | pending  | pending |
 * | `checking`  | an id is known (resume, reload) but no status read yet  | done     | pending |
 * | `accepted`  | ACCEPTED (from the 202 or a status read)                | done     | pending |
 * | `running`   | RUNNING                                                 | done     | active  |
 * | `completed` | COMPLETED                                               | done     | done    |
 * | `failed`    | FAILED                                                  | done     | failed  |
 *
 * A request error or a client time-out keeps the last stage and stops the motion (`paused`).
 */
export type ProgressStage =
  "sending" | "unsent" | "checking" | "accepted" | "running" | "completed" | "failed";
export type StageMark = "done" | "active" | "pending" | "failed";

export interface ProgressView {
  stage: ProgressStage;
  /** The backend's status value as shown next to "Status" (or SUBMITTING / — before one exists). */
  statusText: string;
  /** Marks of the two stages: received, then the agent's run. */
  marks: readonly [StageMark, StageMark];
  /** Still submitting or polling: the visual may move. */
  active: boolean;
  /** Polling stopped on a request error or the client time-out; the inspection may still run. */
  paused: boolean;
}

const MARKS: Record<ProgressStage, readonly [StageMark, StageMark]> = {
  sending: ["active", "pending"],
  unsent: ["pending", "pending"],
  checking: ["done", "pending"],
  accepted: ["done", "pending"],
  running: ["done", "active"],
  completed: ["done", "done"],
  failed: ["done", "failed"],
};

export function progressView(state: InspectionState, L: Lexicon): ProgressView {
  const reported = state.status?.status ?? state.acceptedStatus;
  const stage: ProgressStage =
    state.phase === "submitting"
      ? "sending"
      : reported === "COMPLETED"
        ? "completed"
        : reported === "FAILED"
          ? "failed"
          : reported === "RUNNING"
            ? "running"
            : reported === "ACCEPTED"
              ? "accepted"
              : state.inspectionId
                ? "checking"
                : "unsent";
  return {
    stage,
    statusText: stage === "sending" ? L.statusSubmitting : (reported ?? L.statusUnknown),
    marks: MARKS[stage],
    active: state.phase === "submitting" || state.phase === "polling",
    paused: state.phase === "request-error" || state.phase === "timed-out",
  };
}

/**
 * The polite live region's text. It depends on the stage and the status only (never on the poll
 * count or the elapsed time), so the DOM, and with it the announcement, changes only when the
 * status does.
 */
export function announcement(view: ProgressView, L: Lexicon): string {
  switch (view.stage) {
    case "sending":
      return L.srSubmitting;
    case "unsent":
      return "";
    case "checking":
      return L.srChecking;
    default:
      return fill(L.srStatus, { status: view.statusText });
  }
}
