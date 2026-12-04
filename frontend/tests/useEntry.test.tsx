import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyDraft, type Draft } from "../src/domain/validation";
import { DRAFT_STORAGE_KEY, DRAFT_VERSION, draftStore } from "../src/entry/draftStore";
import { DRAFT_SAVE_DELAY_MS, useEntry } from "../src/entry/useEntry";
import { emptySession, OTHER } from "../src/entry/examSession";
import { SESSION_STORAGE_KEY } from "../src/entry/sessionStore";
import { SAMPLES } from "../src/samples/samples";
import { fill, LEXICON } from "../src/themes/lexicon";

/** Task 3.1 (Req 8.1–8.2, 4.2): two steps, validation shown after an attempt, the stored draft. */
const M = LEXICON.containment;
const stored = () => window.localStorage.getItem(DRAFT_STORAGE_KEY);
const sample = () => structuredClone(SAMPLES[0]!.draft);

function setup(owner: string | null = "user-a") {
  return renderHook((p: { owner: string | null }) => useEntry({ owner: p.owner, messages: M }), {
    initialProps: { owner },
  });
}

afterEach(() => vi.useRealTimers());

describe("two steps (Req 8.1)", () => {
  it("starts at step 1 with no error shown, and cannot leave step 1 without a question", () => {
    const { result } = setup();
    expect(result.current.step).toBe(1);
    expect(result.current.errors).toEqual({});
    expect(result.current.allErrors.stem).toBe(M.errEmptyQuestion);
    expect(result.current.stepValid[1]).toBe(false);

    let moved = true;
    act(() => {
      moved = result.current.next();
    });
    expect(moved).toBe(false);
    expect(result.current.step).toBe(1);
    expect(result.current.errors).toEqual({ stem: M.errEmptyQuestion });
  });

  it("errors follow the typing once shown; step 2's errors wait for a submit", () => {
    const { result } = setup();
    act(() => void result.current.next());
    act(() => result.current.update({ stem: "Which service stores objects?" }));
    expect(result.current.errors).toEqual({});
    act(() => void result.current.next());
    expect(result.current.step).toBe(2);
    expect(result.current.errors).toEqual({}); // answers not attempted yet
    expect(result.current.allErrors.options).toBe(M.errTooFewAnswers);
    expect(result.current.canSubmit).toBe(false);

    let request: unknown = "unset";
    act(() => {
      request = result.current.submit();
    });
    expect(request).toBeNull();
    expect(result.current.errors.options).toBe(M.errTooFewAnswers);
    expect(result.current.step).toBe(2);
  });

  it("back returns to step 1 and keeps everything", () => {
    const { result } = setup();
    act(() => result.current.load(sample()));
    act(() => void result.current.next());
    act(() => result.current.back());
    expect(result.current.step).toBe(1);
    expect(result.current.draft.stem).toBe(SAMPLES[0]!.draft.stem);
  });

  it("a valid draft submits the API request; an invalid stem sends the user back to step 1", () => {
    const { result } = setup();
    act(() => result.current.load(sample()));
    act(() => void result.current.next());
    expect(result.current.canSubmit).toBe(true);
    let request: ReturnType<typeof result.current.submit> = null;
    act(() => {
      request = result.current.submit();
    });
    expect(request).toMatchObject({ stem: SAMPLES[0]!.draft.stem, format: "SINGLE_ANSWER" });

    act(() => result.current.update({ stem: " " }));
    act(() => {
      request = result.current.submit();
    });
    expect(request).toBeNull();
    expect(result.current.step).toBe(1);
    expect(result.current.errors.stem).toBe(M.errEmptyQuestion);
  });

  it("single answer keeps one key; switching from multiple keeps only the first", () => {
    const { result } = setup();
    act(() => result.current.setFormat("MULTIPLE_ANSWER"));
    act(() => result.current.updateOption(1, { isCorrect: true }));
    act(() => result.current.updateOption(2, { isCorrect: true }));
    expect(result.current.draft.options.map((o) => o.isCorrect)).toEqual([false, true, true, false]);
    act(() => result.current.setFormat("SINGLE_ANSWER"));
    expect(result.current.draft.options.map((o) => o.isCorrect)).toEqual([false, true, false, false]);
    act(() => result.current.updateOption(3, { isCorrect: true }));
    expect(result.current.draft.options.map((o) => o.isCorrect)).toEqual([false, false, false, true]);
  });

  it("answers stay within 2 to 10 rows; notes get free ids note-1, note-2, …", () => {
    const { result } = setup();
    for (let i = 0; i < 12; i++) act(() => result.current.addOption());
    expect(result.current.draft.options).toHaveLength(10);
    for (let i = 0; i < 12; i++) act(() => result.current.removeOption(0));
    expect(result.current.draft.options).toHaveLength(2);
    act(() => result.current.addChunk());
    act(() => result.current.addChunk());
    act(() => result.current.removeChunk(0));
    act(() => result.current.addChunk());
    expect(result.current.draft.chunks.map((c) => c.chunkId)).toEqual(["note-2", "note-1"]);
  });
});

describe("the draft in localStorage (Req 4.2, 8.2)", () => {
  it("writes after typing pauses (debounced), not on every key", () => {
    vi.useFakeTimers();
    const { result } = setup();
    act(() => result.current.update({ stem: "W" }));
    act(() => result.current.update({ stem: "Wh" }));
    act(() => vi.advanceTimersByTime(DRAFT_SAVE_DELAY_MS - 1));
    expect(stored()).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(JSON.parse(stored()!)).toMatchObject({ v: DRAFT_VERSION, owner: "user-a", draft: { stem: "Wh" } });
  });

  it("a submit writes at once, so a 401 straight after cannot lose the draft", () => {
    vi.useFakeTimers();
    const { result } = setup();
    act(() => result.current.update({ stem: "Kept on submit" }));
    act(() => void result.current.submit());
    expect(stored()).toContain("Kept on submit");
  });

  it("unmounting (page going away) writes the pending draft", () => {
    vi.useFakeTimers();
    const { result, unmount } = setup();
    act(() => result.current.update({ stem: "Kept on unmount" }));
    unmount();
    expect(stored()).toContain("Kept on unmount");
  });

  it("restores the owner's draft on load, at step 1", () => {
    const d: Draft = { ...sample(), stem: "Restored" };
    draftStore.save("user-a", d);
    const { result } = setup();
    expect(result.current.draft).toEqual(d);
    expect(result.current.step).toBe(1);
  });

  it("gives another user an empty form and does not keep the first user's draft for them", () => {
    draftStore.save("user-a", { ...sample(), stem: "A's question" });
    vi.useFakeTimers();
    const { result } = setup("user-b");
    expect(result.current.draft).toEqual(emptyDraft());
    act(() => vi.advanceTimersByTime(DRAFT_SAVE_DELAY_MS));
    expect(stored()).toBeNull();
  });

  it.each([
    ["not JSON", "{oops"],
    ["another version", JSON.stringify({ v: DRAFT_VERSION + 1, owner: "user-a", draft: emptyDraft() })],
    // v1 drafts carried the exam fields now in the session; they are dropped, not migrated
    [
      "a version-1 draft",
      JSON.stringify({ v: 1, owner: "user-a", draft: { ...emptyDraft(), examName: "" } }),
    ],
    [
      "an old shape",
      JSON.stringify({ v: DRAFT_VERSION, owner: "user-a", draft: { stem: "x", options: [{ text: "a" }] } }),
    ],
    ["null", "null"],
  ])("falls back to an empty form for %s and removes it", (_why, raw) => {
    window.localStorage.setItem(DRAFT_STORAGE_KEY, raw);
    const { result } = setup();
    expect(result.current.draft).toEqual(emptyDraft());
    expect(stored()).toBeNull();
  });

  it("signed out by a 401: the same user keeps draft and step; someone else starts empty", () => {
    const { result, rerender } = setup("user-a");
    act(() => result.current.load(sample()));
    act(() => void result.current.next());
    rerender({ owner: null }); // the Gate is shown; the hook stays mounted above it
    expect(result.current.step).toBe(2);
    rerender({ owner: "user-a" });
    expect(result.current.step).toBe(2);
    expect(result.current.draft.stem).toBe(SAMPLES[0]!.draft.stem);
    rerender({ owner: null });
    rerender({ owner: "user-b" });
    expect(result.current.draft).toEqual(emptyDraft());
    expect(result.current.step).toBe(1);
  });

  it("an accepted question is cleared here and in storage; the objective goes with it", () => {
    const { result } = setup();
    act(() => result.current.load({ ...sample(), objective: "An objective" }));
    act(() => result.current.sent());
    expect(result.current.draft).toEqual(emptyDraft());
    expect(stored()).toBeNull(); // an empty draft is not stored
  });

  it("sign-out (discard) leaves nothing behind", () => {
    const { result } = setup();
    act(() => result.current.load(sample()));
    act(() => void result.current.submit());
    expect(stored()).not.toBeNull();
    act(() => result.current.discard());
    expect(stored()).toBeNull();
    expect(result.current.draft).toEqual(emptyDraft());
  });
});

describe("the exam session (Req 8.3, 9.4)", () => {
  const storedSession = () => window.localStorage.getItem(SESSION_STORAGE_KEY);

  it("is saved for its owner and restored after a reload", () => {
    vi.useFakeTimers();
    const first = setup();
    act(() => first.result.current.choosePreset("DVA-C02"));
    act(() => first.result.current.updateSession({ styleGuidelines: "Scenario-based." }));
    act(() => vi.advanceTimersByTime(DRAFT_SAVE_DELAY_MS));
    expect(JSON.parse(storedSession()!)).toMatchObject({ owner: "user-a", session: { preset: "DVA-C02" } });
    first.unmount();

    const again = setup(); // a reload: a new hook reads the browser
    expect(again.result.current.session).toMatchObject({
      preset: "DVA-C02",
      level: "ASSOCIATE",
      styleGuidelines: "Scenario-based.",
    });
    again.unmount();
    expect(setup("user-b").result.current.session).toEqual(emptySession());
  });

  it("goes into the request; a custom level inside the style guidelines", () => {
    const { result } = setup();
    act(() => result.current.load(sample()));
    act(() => result.current.choosePreset("AIF-C01"));
    act(() => result.current.updateSession({ level: OTHER, levelText: "first-year university" }));
    let request: ReturnType<typeof result.current.submit> = null;
    act(() => {
      request = result.current.submit();
    });
    expect(request!.examContext).toEqual({
      examName: "AWS Certified AI Practitioner",
      examCode: "AIF-C01",
      styleGuidelines: "Target level: first-year university.",
    });
  });

  it("a session over a limit blocks the submit, with the error on the session field", () => {
    const { result } = setup();
    act(() => result.current.load(sample()));
    act(() => result.current.updateSession({ preset: OTHER, examCode: "x".repeat(51) }));
    expect(result.current.sessionErrors["session.examCode"]).toBe(fill(M.errTooLong, { max: 50 }));
    let request: ReturnType<typeof result.current.submit> = null;
    act(() => {
      request = result.current.submit();
    });
    expect(request).toBeNull();
    expect(result.current.errors["session.examCode"]).toBeDefined();
  });

  it("is kept after a sent question, by Clear and by loading a sample", () => {
    const { result } = setup();
    act(() => result.current.choosePreset("SAP-C02"));
    act(() => result.current.load(sample()));
    act(() => result.current.clear());
    act(() => result.current.load(sample()));
    act(() => result.current.sent());
    expect(result.current.draft).toEqual(emptyDraft());
    expect(result.current.session.preset).toBe("SAP-C02");
    expect(JSON.parse(storedSession()!).session.preset).toBe("SAP-C02");
  });

  it("sign-out (discard) clears it here and in the browser", () => {
    const { result } = setup();
    act(() => result.current.choosePreset("SAP-C02"));
    act(() => void result.current.submit()); // flushes
    expect(storedSession()).not.toBeNull();
    act(() => result.current.discard());
    expect(storedSession()).toBeNull();
    expect(result.current.session).toEqual(emptySession());
  });
});
