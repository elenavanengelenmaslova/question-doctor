import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { InspectionRequest } from "../src/domain/types";
import { emptyDraft, LIMITS, type Draft } from "../src/domain/validation";
import { EntryForm } from "../src/entry/EntryForm";
import { emptySession } from "../src/entry/examSession";
import { answerLetter, SKINS } from "../src/entry/skins";
import { toRequest } from "../src/entry/toRequest";
import { useEntry } from "../src/entry/useEntry";
import { fill, LEXICON, type ThemeId } from "../src/themes/lexicon";
import { ThemeProvider, useTheme } from "../src/themes/ThemeContext";

/**
 * Task 3.4 (Req 6.1, 8.1): the skinned entry (Stepper, AnswerRow, Extras) behaves the same in every
 * theme: the step indicator and its announcements, native radio/checkbox ticks with names that say
 * which answer they mark, add/remove limits and focus, the extras, and the per-theme skin flags.
 */
const THEMES = Object.keys(LEXICON) as ThemeId[];

/** A store that hands the hook a starting draft and keeps nothing. */
const storeWith = (draft: Draft | null) => ({ read: () => draft, save: () => {}, clear: () => {} });
const noSession = { read: () => null, save: () => {}, clear: () => {} };

function Harness({ draft, onSubmit }: { draft: Draft | null; onSubmit: (r: InspectionRequest) => void }) {
  const { L } = useTheme();
  const entry = useEntry({ owner: "user-1", messages: L, store: storeWith(draft), sessionStore: noSession });
  return <EntryForm disabled={false} onSubmit={onSubmit} entry={entry} />;
}

function renderEntry(theme: ThemeId, draft: Draft | null = null) {
  const sent: InspectionRequest[] = [];
  render(
    <ThemeProvider initial={theme}>
      <Harness draft={draft} onSubmit={(r) => sent.push(r)} />
    </ThemeProvider>,
  );
  return { L: LEXICON[theme], sent, user: userEvent.setup() };
}

/** A valid question with `n` written answers (the first one the key) and optional notes. */
function written(n = 4, patch: Partial<Draft> = {}): Draft {
  const d = emptyDraft();
  const options = Array.from({ length: n }, (_, i) => ({
    id: `k${i}`,
    text: `Option ${i + 1}`,
    isCorrect: i === 0,
    explanation: "",
  }));
  return { ...d, stem: "Which service stores objects?", options, ...patch };
}

const rows = () => screen.getAllByTestId(/^option-\d+$/);
const announcer = () => screen.getByTestId("entry-announcer");
const stepItems = () => within(screen.getByTestId("entry-steps")).getAllByRole("listitem");
const field = (id: string) => document.getElementById(id) as HTMLInputElement;

async function toStep2(user: ReturnType<typeof userEvent.setup>, L: (typeof LEXICON)[ThemeId]) {
  await user.click(screen.getByRole("button", { name: L.next }));
}

describe("Stepper (Req 8.1)", () => {
  it.each(THEMES)(
    "%s: aria-current, 'Step n of 2', announcements; step 1 blocked while invalid",
    async (theme) => {
      const { L, user } = renderEntry(theme);
      const step = (n: number) => fill(L.stepOf, { n, total: 2 });
      expect(stepItems()[0]).toHaveAttribute("aria-current", "step");
      expect(stepItems()[0]).toHaveTextContent(`${step(1)}:`);
      expect(stepItems()[1]).not.toHaveAttribute("aria-current");
      expect(stepItems()[1]).toHaveTextContent(`${step(2)}:`);
      expect(screen.getByTestId("step-announcer")).toHaveTextContent(`${step(1)}: ${L.stepQuestion}`);

      // invalid: stays on step 1, the error is shown and the question focused
      await toStep2(user, L);
      expect(stepItems()[0]).toHaveAttribute("aria-current", "step");
      expect(screen.getByTestId("entry-step-2")).not.toBeVisible();
      expect(screen.getByText(L.errEmptyQuestion)).toBeInTheDocument();
      expect(field("field-stem")).toHaveFocus();

      await user.type(field("field-stem"), "Which service stores objects?");
      await toStep2(user, L);
      expect(stepItems()[1]).toHaveAttribute("aria-current", "step");
      expect(stepItems()[0]).toHaveTextContent(L.stepCompleted);
      expect(screen.getByTestId("step-announcer")).toHaveTextContent(`${step(2)}: ${L.stepAnswers}`);
      expect(field("field-options.0.text")).toHaveFocus();

      await user.click(screen.getByRole("button", { name: L.back }));
      expect(stepItems()[0]).toHaveAttribute("aria-current", "step");
      expect(screen.getByTestId("step-announcer")).toHaveTextContent(`${step(1)}: ${L.stepQuestion}`);
      expect(field("field-stem")).toHaveFocus();
    },
  );
});

describe("AnswerRow (Req 8.1)", () => {
  it.each(THEMES)(
    "%s: radios for single answer, checkboxes for multiple, named by their answer",
    async (theme) => {
      const { L, user } = renderEntry(theme, written(3));
      await toStep2(user, L);
      const name = (letter: string) => fill(L.markCorrectLabel, { correct: L.correct, letter });
      for (const letter of ["A", "B", "C"]) {
        expect(screen.getByRole("radio", { name: name(letter) })).toBeInTheDocument();
        expect(
          screen.getByRole("textbox", { name: fill(L.answerTextLabel, { letter }) }),
        ).toBeInTheDocument();
        expect(screen.getByRole("button", { name: fill(L.removeAnswer, { letter }) })).toBeEnabled();
      }
      expect(screen.queryAllByRole("checkbox")).toHaveLength(0);

      await user.click(screen.getByRole("button", { name: L.back }));
      await user.click(screen.getByRole("radio", { name: new RegExp(L.multi) }));
      await toStep2(user, L);
      expect(screen.getAllByRole("checkbox", { name: /answer [A-C]$/ })).toHaveLength(3);
      expect(screen.queryAllByRole("radio", { name: name("A") })).toHaveLength(0);
    },
  );

  it.each(THEMES)("%s: arrow keys move the single key", async (theme) => {
    const { L, user } = renderEntry(theme, written(3));
    await toStep2(user, L);
    const radio = (letter: string) =>
      screen.getByRole("radio", { name: fill(L.markCorrectLabel, { correct: L.correct, letter }) });
    radio("A").focus();
    await user.keyboard("{ArrowDown}");
    expect(radio("B")).toBeChecked();
    expect(radio("A")).not.toBeChecked();
    expect(rows()[1]).toHaveClass("is-key");
    await user.keyboard("{ArrowDown}");
    expect(radio("C")).toBeChecked();
    expect(screen.getAllByRole("radio", { checked: true, name: /answer [A-C]$/ })).toHaveLength(1);
  });

  it.each(THEMES)("%s: the letter toggles the explanation with aria-expanded", async (theme) => {
    const { L, user } = renderEntry(theme, written(3));
    await toStep2(user, L);
    const toggle = screen.getByRole("button", { name: fill(L.explainToggle, { letter: "A" }) });
    const exp = field("field-options.0.explanation");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveAttribute("aria-controls", "answer-exp-0");
    expect(exp).not.toBeVisible();
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(exp).toBeVisible();
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(exp).not.toBeVisible();
  });
});

describe("add / remove answers (Req 8.1)", () => {
  it.each(THEMES)("%s: disabled at 10 and at 2, focus and announcements", async (theme) => {
    const { L, user } = renderEntry(theme, written(4));
    await toStep2(user, L);
    const add = screen.getByRole("button", { name: L.addAnswer });
    for (let n = 4; n < LIMITS.optionsMax; n++) {
      await user.click(add);
      expect(field(`field-options.${n}.text`)).toHaveFocus();
      expect(announcer()).toHaveTextContent(fill(L.answerAdded, { letter: answerLetter(n) }));
    }
    expect(rows()).toHaveLength(10);
    expect(add).toBeDisabled();

    // removing a middle answer focuses the one now in its place; the last one focuses the new last
    await user.click(screen.getByRole("button", { name: fill(L.removeAnswer, { letter: "C" }) }));
    expect(field("field-options.2.text")).toHaveFocus();
    expect(field("field-options.2.text")).toHaveValue("Option 4");
    expect(announcer()).toHaveTextContent(fill(L.answerRemoved, { count: 9 }));
    expect(add).toBeEnabled();
    await user.click(screen.getByRole("button", { name: fill(L.removeAnswer, { letter: "I" }) }));
    expect(field("field-options.7.text")).toHaveFocus();

    while (rows().length > LIMITS.optionsMin) {
      await user.click(screen.getByRole("button", { name: fill(L.removeAnswer, { letter: "A" }) }));
    }
    expect(rows()).toHaveLength(2);
    expect(announcer()).toHaveTextContent(fill(L.answerRemoved, { count: 2 }));
    for (const letter of ["A", "B"]) {
      expect(screen.getByRole("button", { name: fill(L.removeAnswer, { letter }) })).toBeDisabled();
    }
  });
});

describe("Extras (Req 8.1)", () => {
  const note = (i: number, text = `Note ${i + 1}`) => ({ chunkId: `note-${i + 1}`, text, source: "" });

  it.each(THEMES)("%s: a failed submit opens the extras on the field with the error", async (theme) => {
    const { L, user, sent } = renderEntry(
      theme,
      written(3, { objective: "x".repeat(LIMITS.objectiveMax + 1) }),
    );
    await toStep2(user, L);
    const details = screen.getByText(L.extras).closest("details")!;
    expect(details).toHaveAttribute("open"); // it has an objective
    await user.click(details.querySelector("summary")!);
    await vi.waitFor(() => expect(details).not.toHaveAttribute("open"));
    await user.click(screen.getByRole("button", { name: L.submit }));
    expect(sent).toEqual([]);
    expect(details).toHaveAttribute("open");
    expect(field("field-objective")).toHaveFocus();
    expect(field("field-objective")).toHaveAttribute("aria-invalid", "true");
  });

  it("a note with no text: the submit reopens the closed extras on that note", async () => {
    const { L, user } = renderEntry("containment", written(3, { chunks: [note(0, "")] }));
    await toStep2(user, L);
    const details = screen.getByText(L.extras).closest("details")!;
    expect(details).toHaveAttribute("open"); // it has a note
    await user.click(details.querySelector("summary")!);
    await vi.waitFor(() => expect(details).not.toHaveAttribute("open"));
    await user.click(screen.getByRole("button", { name: L.submit }));
    expect(details).toHaveAttribute("open");
    expect(field("field-chunks.0.text")).toHaveFocus();
  });

  it.each(THEMES)("%s: adding and removing notes moves focus", async (theme) => {
    const { L, user } = renderEntry(theme, written(3, { chunks: [note(0)] }));
    await toStep2(user, L);
    await user.click(screen.getByRole("button", { name: L.addNote }));
    expect(field("field-chunks.1.text")).toHaveFocus();
    expect(field("field-chunks.1.chunkId")).toHaveValue("note-2");
    const removes = () => screen.getAllByRole("button", { name: new RegExp(`^${L.removeChunk} \\d+$`) });
    await user.click(removes()[1]!);
    expect(field("field-chunks.0.text")).toHaveFocus();
    await user.click(removes()[0]!);
    expect(screen.getByRole("button", { name: L.addNote })).toHaveFocus();
    expect(screen.queryByTestId("note-0")).toBeNull();
  });

  it("at most 20 notes", async () => {
    const chunks = Array.from({ length: LIMITS.chunksMax - 1 }, (_, i) => note(i));
    const { L, user, sent } = renderEntry("pro", written(3, { chunks }));
    await toStep2(user, L);
    const add = screen.getByRole("button", { name: L.addNote });
    expect(add).toBeEnabled();
    await user.click(add);
    expect(screen.getAllByTestId(/^note-\d+$/)).toHaveLength(20);
    expect(add).toBeDisabled();
    expect(field("field-chunks.19.chunkId")).toHaveValue("note-20");
    await user.type(field("field-chunks.19.text"), "The last note.");
    await user.click(screen.getByRole("button", { name: L.submit }));
    expect(sent[0]!.referenceChunks).toHaveLength(20);
  });
});

describe("skins (Req 6.1)", () => {
  it("per-theme flags", () => {
    expect(SKINS.containment).toMatchObject({ compactStepper: true, markWord: true, markFirst: false });
    expect(SKINS.mad).toMatchObject({ compactStepper: false, markWord: true, markFirst: false });
    expect(SKINS.pro).toMatchObject({ compactStepper: false, markWord: false, markFirst: true });
    expect(SKINS.containment.stepMark(1, "done")).toBe("✓");
    expect(SKINS.containment.stepMark(2, "todo")).toBe("2");
    expect(SKINS.pro.stepMark(1, "current")).toBe("1");
    expect(SKINS.mad.stepMark(1, "current")).toBe("");
    expect(SKINS.mad.stepPrefix(2)).toBe("2 · ");
    expect(SKINS.pro.stepPrefix(2)).toBe("");
  });

  it.each(THEMES)("%s: the skin decides the phone bar and the tick word", async (theme) => {
    const { L, user } = renderEntry(theme, written(3));
    expect(!!document.querySelector(".step-compact")).toBe(SKINS[theme].compactStepper);
    await toStep2(user, L);
    const words = [...document.querySelectorAll(".mark-word")].map((w) => w.textContent);
    expect(words).toEqual(SKINS[theme].markWord ? [L.correct, L.correctUnmarked, L.correctUnmarked] : []);
  });

  /** The kind of each focusable part of a row, in DOM (= tab) order. */
  const order = (row: HTMLElement) =>
    [...row.querySelectorAll<HTMLElement>("input, button")]
      .filter((el) => !el.closest("[hidden]"))
      .map((el) =>
        el.classList.contains("mark-input")
          ? "mark"
          : el.classList.contains("answer-letter")
            ? "letter"
            : el.classList.contains("answer-remove")
              ? "remove"
              : "text",
      );

  it.each(THEMES)("%s: row order follows the skin", async (theme) => {
    const { L, user } = renderEntry(theme, written(3));
    await toStep2(user, L);
    const expected = SKINS[theme].markFirst
      ? ["mark", "text", "letter", "remove"]
      : ["letter", "text", "mark", "remove"];
    for (const row of rows()) expect(order(row)).toEqual(expected);
  });

  it("Professional: Tab walks a row in its visual order (tick, text, letter, remove)", async () => {
    const { L, user } = renderEntry("pro", written(3));
    await toStep2(user, L);
    const row = within(rows()[1]!);
    const tick = row.getByRole("radio");
    tick.focus();
    await user.tab();
    expect(row.getByRole("textbox", { name: fill(L.answerTextLabel, { letter: "B" }) })).toHaveFocus();
    await user.tab();
    expect(row.getByRole("button", { name: fill(L.explainToggle, { letter: "B" }) })).toHaveFocus();
    await user.tab();
    expect(row.getByRole("button", { name: fill(L.removeAnswer, { letter: "B" }) })).toHaveFocus();
  });
});

/** A small seeded generator (mulberry32): the same seed always gives the same sequence. */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("property: any add/remove sequence keeps 2–10 answers and letters A…J contiguous", () => {
  const LETTERS = "abcdefghij";

  it("200 seeded sequences of 40 steps on the entry state", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const next = random(seed);
      const { result, unmount } = renderHook(() =>
        useEntry({
          owner: "u",
          messages: LEXICON.pro,
          store: storeWith(written(4)),
          sessionStore: noSession,
        }),
      );
      for (let step = 0; step < 40; step++) {
        const n = result.current.draft.options.length;
        act(() => {
          if (next() < 0.5) result.current.addOption();
          else result.current.removeOption(Math.floor(next() * n));
        });
        const options = result.current.draft.options;
        const ctx = `seed ${seed}, step ${step}`;
        expect(options.length, ctx).toBeGreaterThanOrEqual(LIMITS.optionsMin);
        expect(options.length, ctx).toBeLessThanOrEqual(LIMITS.optionsMax);
        expect(new Set(options.map((o) => o.id)).size, ctx).toBe(options.length);
        const ids = toRequest(result.current.draft, emptySession()).options.map((o) => o.id);
        expect(ids.join(""), ctx).toBe(LETTERS.slice(0, options.length));
      }
      unmount();
    }
  });

  it.each(THEMES)("%s: the rendered letters stay A… after a seeded sequence of clicks", async (theme) => {
    const { L, user } = renderEntry(theme, written(4));
    await toStep2(user, L);
    const next = random(7);
    for (let step = 0; step < 30; step++) {
      const add = screen.getByRole("button", { name: L.addAnswer }) as HTMLButtonElement;
      const n = rows().length;
      if (next() < 0.5) {
        if (!add.disabled) fireEvent.click(add);
      } else {
        const letter = answerLetter(Math.floor(next() * n));
        const remove = screen.getByRole("button", {
          name: fill(L.removeAnswer, { letter }),
        }) as HTMLButtonElement;
        if (!remove.disabled) fireEvent.click(remove);
      }
      const letters = rows().map((r) => r.querySelector(".answer-letter")!.textContent);
      expect(letters.join("")).toBe("ABCDEFGHIJ".slice(0, letters.length));
      expect(letters.length).toBeGreaterThanOrEqual(2);
      expect(letters.length).toBeLessThanOrEqual(10);
    }
  });
});
