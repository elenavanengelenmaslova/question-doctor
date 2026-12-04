import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import type { InspectionStatusResponse, ProposedQuestion } from "../src/domain/types";
import { DRAFT_STORAGE_KEY } from "../src/entry/draftStore";
import { emptySession, type ExamSession } from "../src/entry/examSession";
import { SESSION_STORAGE_KEY, SESSION_VERSION } from "../src/entry/sessionStore";
import { correctedQuestionText } from "../src/results/copyText";
import { Results } from "../src/results/Results";
import { COPY_RESET_MS } from "../src/results/ResultsFooter";
import { toResultsView } from "../src/results/resultsView";
import { ThemeProvider } from "../src/themes/ThemeContext";
import { LEXICON, type ThemeId } from "../src/themes/lexicon";
import { fixtures, QUESTION_LABEL, renderWith, scriptedClient } from "./helpers";

/*
 * Task 4.4 (Req 9.4): "Copy corrected question" and "next question", in all three themes.
 * Clicks use fireEvent: userEvent.setup() installs its own clipboard, which would hide the stub.
 */
const THEMES = Object.keys(LEXICON) as ThemeId[];
const MARKS = { correct: "(correct)", explanation: "Explanation:" };

function stubClipboard(writeText: ((text: string) => Promise<void>) | undefined) {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: writeText ? { writeText: vi.fn(writeText) } : undefined,
  });
  return navigator.clipboard as unknown as { writeText: ReturnType<typeof vi.fn> } | undefined;
}

function renderResults(response: InspectionStatusResponse, theme: ThemeId, onNext = vi.fn()) {
  render(
    <ThemeProvider initial={theme}>
      <Results view={toResultsView(response)} onNext={onNext} />
    </ThemeProvider>,
  );
  return onNext;
}

const proposalOf = (r: InspectionStatusResponse) =>
  (r.report as unknown as { proposal: { question: ProposedQuestion } }).proposal.question;

describe("correctedQuestionText: the copied text (Req 9.4)", () => {
  it("single answer: stem, blank line, lettered options, the key marked, explanations indented", () => {
    const q: ProposedQuestion = {
      stem: "  Which service stores objects? ",
      format: "MULTIPLE_CHOICE",
      options: [
        { id: "opt-x", text: "Amazon S3", isCorrect: true, explanation: "Object storage." },
        { id: "opt-y", text: "Amazon EBS", isCorrect: false, explanation: "  " },
        { id: "opt-z", text: "Amazon EFS", isCorrect: false },
      ],
    };
    expect(correctedQuestionText(q, MARKS)).toBe(
      [
        "Which service stores objects?",
        "",
        "A. Amazon S3 (correct)",
        "   Explanation: Object storage.",
        "B. Amazon EBS",
        "C. Amazon EFS",
      ].join("\n"),
    );
  });

  it("multiple answer: every correct option carries the marker; no internal ids", () => {
    const q = proposalOf(fixtures.unresolved);
    const text = correctedQuestionText(q, MARKS);
    const heads = text.split("\n").filter((l) => /^[A-J]\. /.test(l));
    expect(heads).toHaveLength(q.options.length);
    q.options.forEach((o, i) => {
      expect(heads[i]).toBe(
        `${String.fromCharCode(65 + i)}. ${o.text.trim()}${o.isCorrect ? " (correct)" : ""}`,
      );
    });
    expect(heads.filter((l) => l.endsWith("(correct)")).length).toBeGreaterThanOrEqual(2);
    expect(text).not.toContain("chunk");
  });
});

describe.each(THEMES)("%s: the results footer", (theme) => {
  const L = LEXICON[theme];
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => {
    vi.useRealTimers();
    stubClipboard(undefined);
  });

  it("copies the complete proposal (never the original), says so politely, then resets", async () => {
    const clip = stubClipboard(async () => {})!;
    renderResults(fixtures.repaired, theme);
    const button = screen.getByTestId("copy-fix");
    expect(button).toHaveTextContent(L.copyFix);
    expect(screen.queryByTestId("copy-unproven")).not.toBeInTheDocument(); // REPAIRED

    await act(async () => fireEvent.click(button));
    const proposal = proposalOf(fixtures.repaired);
    expect(clip.writeText).toHaveBeenCalledWith(
      correctedQuestionText(proposal, { correct: L.copyCorrectMark, explanation: L.copyExplanation }),
    );
    const copied = clip.writeText.mock.calls[0]![0] as string;
    expect(copied.startsWith(proposal.stem.trim())).toBe(true);
    expect(copied).not.toContain(fixtures.repaired.report!.original.stem);

    const live = screen.getByTestId("copy-live");
    expect(live).toHaveAttribute("aria-live", "polite");
    expect(live).toHaveTextContent(L.copied);
    expect(button).toHaveTextContent(L.copied);
    act(() => vi.advanceTimersByTime(COPY_RESET_MS));
    expect(live).toHaveTextContent("");
    expect(button).toHaveTextContent(L.copyFix);
  });

  it("a refused clipboard shows the text selected in a read-only field to copy by hand", async () => {
    stubClipboard(async () => {
      throw new DOMException("denied", "NotAllowedError");
    });
    renderResults(fixtures.repaired, theme);
    await act(async () => fireEvent.click(screen.getByTestId("copy-fix")));
    const field = screen.getByLabelText(L.copyTextLabel) as HTMLTextAreaElement;
    expect(field).toHaveAttribute("readonly");
    expect(field.value).toBe(
      correctedQuestionText(proposalOf(fixtures.repaired), {
        correct: L.copyCorrectMark,
        explanation: L.copyExplanation,
      }),
    );
    expect(field).toHaveFocus();
    expect(field.selectionEnd - field.selectionStart).toBe(field.value.length);
    expect(screen.getByText(L.copyManual, { selector: "p:not(.sr-only)" })).toBeVisible();
    expect(screen.getByTestId("copy-live")).toHaveTextContent(L.copyManual);
  });

  it("no Clipboard API (insecure origin): the same manual fallback", async () => {
    stubClipboard(undefined);
    renderResults(fixtures.repaired, theme);
    await act(async () => fireEvent.click(screen.getByTestId("copy-fix")));
    expect(screen.getByTestId("copy-manual")).toBeInTheDocument();
  });

  it("UNRESOLVED with a proposal: still copyable, described as not proven", () => {
    stubClipboard(async () => {});
    renderResults(fixtures.unresolved, theme);
    const button = screen.getByTestId("copy-fix");
    expect(screen.getByTestId("copy-unproven")).toHaveTextContent(L.copyUnproven);
    expect(button).toHaveAccessibleDescription(L.copyUnproven);
  });

  it("no proposal (REVIEW_ONLY): no copy button, the next button only", () => {
    const onNext = renderResults(fixtures.reviewOnly, theme);
    expect(screen.queryByTestId("copy-fix")).not.toBeInTheDocument();
    const next = screen.getByRole("button", { name: L.again });
    fireEvent.click(next);
    expect(onNext).toHaveBeenCalledOnce();
  });
});

describe("next question (Req 9.4): clears the question, keeps the exam session", () => {
  const session: ExamSession = {
    ...emptySession(),
    preset: "other",
    examName: "Grade 10 biology final",
    examCode: "BIO-101",
    level: "other",
    levelText: "Grade 10",
    styleGuidelines: "Scenario-based.",
  };

  it.each(THEMES)("%s: back to an empty step 1 with the focus in the question field", async (theme) => {
    const L = LEXICON[theme];
    window.localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ v: SESSION_VERSION, owner: "user-1", session }),
    );
    window.history.replaceState(null, "", `/?inspection=${fixtures.repaired.inspectionId}`);
    const { client, calls } = scriptedClient([fixtures.repaired]);
    const user = userEvent.setup();
    renderWith(<App client={client} />, { theme });
    await screen.findByTestId("results");

    await user.click(screen.getByTestId("next-question"));
    const stem = await screen.findByLabelText(QUESTION_LABEL);
    expect(stem).toHaveValue("");
    expect(stem).toHaveFocus();
    expect(screen.queryByTestId("results")).not.toBeInTheDocument();
    expect(window.location.search).not.toContain("inspection=");
    expect(screen.getByLabelText(L.examNameLabel)).toHaveValue("Grade 10 biology final");
    expect(screen.getByLabelText(L.levelTextLabel)).toHaveValue("Grade 10");
    expect(calls.start).toBe(0);
    await waitFor(() =>
      expect(JSON.parse(window.localStorage.getItem(SESSION_STORAGE_KEY)!).session).toEqual(session),
    );
    expect(window.localStorage.getItem(DRAFT_STORAGE_KEY) ?? "").not.toContain(
      fixtures.repaired.report!.original.stem,
    );
  });
});
