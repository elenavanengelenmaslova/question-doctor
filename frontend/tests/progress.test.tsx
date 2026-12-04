import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RequestError, type InspectionClient } from "../src/api/client";
import { App } from "../src/App";
import type { InspectionStatus, InspectionStatusResponse } from "../src/domain/types";
import { InspectionProgress } from "../src/progress/InspectionProgress";
import { announcement, progressView, type ProgressStage } from "../src/progress/progressView";
import type { InspectionState } from "../src/state/useInspection";
import { fill, LEXICON, type ThemeId } from "../src/themes/lexicon";
import { ThemeProvider } from "../src/themes/ThemeContext";
import { fixtures, renderWith } from "./helpers";

/** Task 4.1 (Req 9.1): progress per theme, driven only by the reported status. */
const THEMES = Object.keys(LEXICON) as ThemeId[];
const ID = "insp-progress-0001";

const polling = (status?: InspectionStatus, extra: Partial<InspectionState> = {}): InspectionState => ({
  phase: status === "COMPLETED" ? "completed" : status === "FAILED" ? "inspection-failed" : "polling",
  inspectionId: ID,
  startedAt: Date.now(),
  polls: 1,
  retries: 0,
  status: status ? { inspectionId: ID, status } : undefined,
  ...extra,
});

const noop = () => {};
function show(
  theme: ThemeId,
  state: InspectionState,
  handlers: Partial<Record<"onResume" | "onReset" | "onSignIn", () => void>> = {},
) {
  const ui = (s: InspectionState) => (
    <ThemeProvider initial={theme}>
      <button type="button">outside</button>
      <InspectionProgress
        state={s}
        onResume={handlers.onResume ?? noop}
        onReset={handlers.onReset ?? noop}
        onSignIn={handlers.onSignIn ?? noop}
      />
    </ThemeProvider>
  );
  const r = render(ui(state));
  return { ...r, update: (s: InspectionState) => r.rerender(ui(s)) };
}

afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(window, "matchMedia");
});

describe("progressView: stages map to reported statuses only", () => {
  const L = LEXICON.pro;
  const cases: [string, InspectionState, ProgressStage, string, string][] = [
    ["submitting", { phase: "submitting", polls: 0, retries: 0 }, "sending", "active,pending", "SUBMITTING"],
    [
      "start failed (no id)",
      { phase: "request-error", polls: 0, retries: 0, error: new RequestError("network", 0, "x") },
      "unsent",
      "pending,pending",
      "—",
    ],
    ["resumed, nothing read yet", polling(undefined), "checking", "done,pending", "—"],
    [
      "202 said ACCEPTED",
      polling(undefined, { acceptedStatus: "ACCEPTED" }),
      "accepted",
      "done,pending",
      "ACCEPTED",
    ],
    ["ACCEPTED", polling("ACCEPTED"), "accepted", "done,pending", "ACCEPTED"],
    ["RUNNING", polling("RUNNING"), "running", "done,active", "RUNNING"],
    ["COMPLETED", polling("COMPLETED"), "completed", "done,done", "COMPLETED"],
    ["FAILED", polling("FAILED"), "failed", "done,failed", "FAILED"],
    [
      "a read status wins over the 202",
      polling("RUNNING", { acceptedStatus: "ACCEPTED" }),
      "running",
      "done,active",
      "RUNNING",
    ],
  ];
  it.each(cases)("%s", (_name, state, stage, marks, statusText) => {
    const v = progressView(state, L);
    expect(v.stage).toBe(stage);
    expect(v.marks.join(",")).toBe(marks);
    expect(v.statusText).toBe(statusText);
  });

  it("a request error or time-out keeps the last stage and stops the motion", () => {
    for (const phase of ["request-error", "timed-out"] as const) {
      const v = progressView(polling("RUNNING", { phase }), L);
      expect(v).toMatchObject({ stage: "running", active: false, paused: true });
    }
  });

  it("the announcement depends on the status only", () => {
    const a = progressView(polling("RUNNING", { polls: 1 }), L);
    const b = progressView(polling("RUNNING", { polls: 7, startedAt: 0 }), L);
    expect(announcement(a, L)).toBe(announcement(b, L));
    expect(announcement(a, L)).toBe(fill(L.srStatus, { status: "RUNNING" }));
  });
});

describe.each(THEMES)("%s progress screen", (theme) => {
  const L = LEXICON[theme];

  it.each(["ACCEPTED", "RUNNING"] as const)(
    "%s: themed title, stages and status, the theme's picture",
    (status) => {
      show(theme, polling(status));
      const section = screen.getByTestId("progress");
      expect(within(section).getByRole("heading", { name: L.progressTitle })).toBeInTheDocument();
      expect(screen.getByTestId("inspection-status")).toHaveTextContent(status);
      expect(screen.getByTestId("inspection-id")).toHaveTextContent(ID);
      expect(screen.getByTestId("stage-0")).toHaveTextContent(L.stageDone);
      expect(screen.getByTestId("stage-1")).toHaveTextContent(L.stageRunning);
      expect(screen.getByTestId("stage-0")).toHaveAttribute("data-state", "done");
      expect(screen.getByTestId("stage-1")).toHaveAttribute(
        "data-state",
        status === "RUNNING" ? "active" : "pending",
      );
      expect(screen.getByTestId("stage-1")).toHaveTextContent(
        L.stageState[status === "RUNNING" ? "active" : "pending"],
      );
      expect(screen.getByText(L.stagesNote)).toBeInTheDocument();
      expect(screen.getByText(new RegExp(`^${L.kvElapsed}`))).toBeInTheDocument();
      const visual = screen.getByTestId("progress-visual");
      expect(visual).toHaveClass(`progress-visual-${theme}`);
      expect(visual).toHaveAttribute("aria-hidden", "true");
      expect(visual).toHaveAttribute("data-stage", status.toLowerCase());
      expect(visual).toHaveAttribute("data-moving", "true");
      expect(screen.getByTestId("progress-live")).toHaveTextContent(fill(L.srStatus, { status }));
    },
  );

  it("COMPLETED: compact, both stages done, no picture, no elapsed clock", () => {
    show(theme, polling("COMPLETED"));
    expect(screen.getByTestId("progress")).toHaveAttribute("data-compact", "true");
    expect(screen.queryByTestId("progress-visual")).not.toBeInTheDocument();
    expect(screen.queryByTestId("progress-elapsed")).not.toBeInTheDocument();
    expect(screen.getByTestId("stage-1")).toHaveAttribute("data-state", "done");
    expect(screen.getByRole("button", { name: L.again })).toBeEnabled();
  });

  it("FAILED: the theme's failure title and the backend's reason, the run marked failed", () => {
    show(theme, {
      ...polling("FAILED"),
      status: { inspectionId: ID, status: "FAILED", failureReason: "TIMEOUT" },
    });
    const alert = screen.getByTestId("inspection-failed");
    expect(alert).toHaveTextContent(L.failedTitle);
    expect(alert).toHaveTextContent(L.failureReason.TIMEOUT);
    expect(within(alert).getByText("TIMEOUT")).toBeInTheDocument();
    expect(screen.getByTestId("stage-1")).toHaveAttribute("data-state", "failed");
    expect(screen.getByTestId("stage-1")).toHaveTextContent(L.stageState.failed);
    expect(screen.queryByTestId("progress-visual")).not.toBeInTheDocument();
  });

  it("unreachable while polling: the request error, 'Check again', the picture stopped", async () => {
    const onResume = vi.fn();
    const error = new RequestError(
      "network",
      0,
      "The inspection service could not be reached. Check your connection.",
    );
    show(theme, polling("RUNNING", { phase: "request-error", error }), { onResume });
    const alert = screen.getByTestId("request-error");
    expect(alert).toHaveTextContent(L.requestFailed);
    expect(alert).toHaveTextContent(error.message);
    expect(alert).toHaveTextContent(L.mayStillRun);
    expect(screen.getByTestId("progress-visual")).toHaveAttribute("data-moving", "false");
    expect(screen.getByTestId("inspection-status")).toHaveTextContent("RUNNING");
    await userEvent.click(within(alert).getByRole("button", { name: L.checkAgain }));
    expect(onResume).toHaveBeenCalledOnce();
  });

  it("401 while polling: 'Sign in again' only", async () => {
    const onSignIn = vi.fn();
    const error = new RequestError("unauthorized", 401, "Sign in first.");
    show(theme, polling("RUNNING", { phase: "request-error", error }), { onSignIn });
    const alert = screen.getByTestId("request-error");
    expect(within(alert).queryByRole("button", { name: L.checkAgain })).not.toBeInTheDocument();
    await userEvent.click(within(alert).getByRole("button", { name: L.signInAgain }));
    expect(onSignIn).toHaveBeenCalledOnce();
  });

  it("client time-out: 'Keep waiting' resumes", async () => {
    const onResume = vi.fn();
    show(theme, polling("RUNNING", { phase: "timed-out" }), { onResume });
    await userEvent.click(screen.getByRole("button", { name: L.keepWaiting }));
    expect(onResume).toHaveBeenCalledOnce();
  });
});

describe("live region, focus and motion", () => {
  it("announces status changes only: not on repeated polls, not as the elapsed clock ticks", () => {
    vi.useFakeTimers();
    const L = LEXICON.containment;
    const { update } = show("containment", { phase: "submitting", polls: 0, retries: 0 });
    const live = screen.getByTestId("progress-live");
    const seen: string[] = [];
    const observer = new MutationObserver(() => seen.push(live.textContent ?? ""));
    observer.observe(live, { childList: true, characterData: true, subtree: true });
    const flush = () => observer.takeRecords().length && seen.push(live.textContent ?? "");

    const at = Date.now();
    update(polling(undefined, { acceptedStatus: "ACCEPTED", startedAt: at, polls: 0 }));
    flush();
    for (let p = 1; p <= 3; p++) {
      update(polling("RUNNING", { startedAt: at, polls: p }));
      act(() => vi.advanceTimersByTime(3000));
      flush();
    }
    update(polling("COMPLETED", { startedAt: at, polls: 4 }));
    flush();
    observer.disconnect();

    const changes = seen.filter((t, i) => t !== seen[i - 1]);
    expect(changes).toEqual([
      fill(L.srStatus, { status: "ACCEPTED" }),
      fill(L.srStatus, { status: "RUNNING" }),
      fill(L.srStatus, { status: "COMPLETED" }),
    ]);
    expect(seen).toEqual(changes); // no mutation at all while the status stayed RUNNING
  });

  it("the live region exists before the first status so the first change is announced", () => {
    show("pro", { phase: "idle", polls: 0, retries: 0 });
    expect(screen.getByTestId("progress-live")).toBeEmptyDOMElement();
    expect(screen.queryByTestId("progress")).not.toBeInTheDocument();
  });

  it("never moves focus while the status changes", () => {
    const { update } = show("mad", polling("ACCEPTED"));
    const outside = screen.getByRole("button", { name: "outside" });
    outside.focus();
    update(polling("RUNNING"));
    update(polling("COMPLETED"));
    expect(document.activeElement).toBe(outside);
  });

  it.each(THEMES)("%s: reduced motion marks the picture so its animations are off", (theme) => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn((q: string) => ({ matches: q.includes("reduce"), media: q })),
    });
    show(theme, polling("RUNNING"));
    expect(screen.getByTestId("progress-visual")).toHaveAttribute("data-motion", "reduced");
  });

  it("without reduced motion the picture may move", () => {
    show("containment", polling("RUNNING"));
    expect(screen.getByTestId("progress-visual")).toHaveAttribute("data-motion", "full");
  });
});

describe("in the app, on the real polling hook", () => {
  const pending = (): Promise<InspectionStatusResponse> => new Promise(() => {});

  it.each(THEMES)(
    "%s: after a start the 202's ACCEPTED is shown until the first status read",
    async (theme) => {
      const client: InspectionClient = {
        start: async () => ({ inspectionId: ID, status: "ACCEPTED" }),
        get: pending,
      };
      const user = userEvent.setup();
      renderWith(<App client={client} />, { theme });
      const L = LEXICON[theme];
      await user.selectOptions(await screen.findByLabelText(L.sampleLabel), "wrong-key");
      await user.click(screen.getByRole("button", { name: L.next }));
      await user.click(screen.getByRole("button", { name: L.submit }));
      expect(await screen.findByTestId("inspection-status")).toHaveTextContent("ACCEPTED");
      expect(screen.getByTestId("progress-visual")).toHaveClass(`progress-visual-${theme}`);
      expect(screen.getByTestId("progress-live")).toHaveTextContent(fill(L.srStatus, { status: "ACCEPTED" }));
    },
  );

  it("a resumed inspection claims no status before the first read", async () => {
    window.history.replaceState(null, "", `/?inspection=${ID}`);
    const client: InspectionClient = {
      start: async () => ({ inspectionId: ID, status: "ACCEPTED" }),
      get: pending,
    };
    renderWith(<App client={client} />, { theme: "pro" });
    expect(await screen.findByTestId("inspection-status")).toHaveTextContent(LEXICON.pro.statusUnknown);
    expect(screen.getByTestId("progress-live")).toHaveTextContent(LEXICON.pro.srChecking);
    expect(screen.getByTestId("stage-1")).toHaveAttribute("data-state", "pending");
  });

  it("RUNNING then COMPLETED: the result follows the compact progress", async () => {
    window.history.replaceState(null, "", `/?inspection=${fixtures.repaired.inspectionId}`);
    const client: InspectionClient = {
      start: async () => ({ inspectionId: fixtures.repaired.inspectionId, status: "ACCEPTED" }),
      get: async () => fixtures.repaired,
    };
    renderWith(<App client={client} />, { theme: "mad" });
    expect(await screen.findByTestId("verdict-raw")).toHaveTextContent("REPAIRED");
    expect(screen.getByTestId("progress")).toHaveAttribute("data-compact", "true");
  });
});
