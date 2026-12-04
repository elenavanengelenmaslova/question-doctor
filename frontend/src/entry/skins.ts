import type { ThemeId } from "../themes/lexicon";
import { answerId } from "./toRequest";

/** Where a step stands relative to the current one. */
export type StepState = "done" | "current" | "todo";

/**
 * The entry's theme-specific parts (design "Skins: one component tree, three looks"). Presentational
 * only: every skin gets the same props, the same events and the same data, and every word still
 * comes from the lexicon. What differs per theme is decided here; how it looks is in entry.css.
 *
 * | Part         | Containment                | Mad Scientist               | Professional          |
 * |--------------|----------------------------|-----------------------------|-----------------------|
 * | Stepper      | dots + dashed line; phone: | two test tubes that fill,   | numbered circles with |
 * |              | "STEP 1 OF 2" bar          | joined by a pipe            | a line under the name |
 * | Answer row   | letter, text, tick, ✕      | coloured vial letter, text, | radio/checkbox, text, |
 * |              |                            | glowing tick, ✕             | letter, ✕             |
 * | Tick word    | CORRECT / CORRECT?         | TRUE / TRUE?                | none (control only)   |
 */
export interface EntrySkin {
  /** The step marker's visible glyph (decorative; the step's state is also read out as text). */
  stepMark: (n: number, state: StepState) => string;
  /** Text before a step's name: the Mad Scientist tubes read "1 · The question". */
  stepPrefix: (n: number) => string;
  /** Containment Lab shows a "STEP 1 OF 2 · …" progress bar instead of the dots on phones. */
  compactStepper: boolean;
  /** Whether the tick shows its word ("CORRECT?") next to the control. */
  markWord: boolean;
  /**
   * Professional puts the tick first and the letter after the text. The DOM follows the visual
   * order so the tab order matches what is seen.
   */
  markFirst: boolean;
}

const numbered = (n: number, state: StepState) => (state === "done" ? "✓" : String(n));

export const SKINS: Record<ThemeId, EntrySkin> = {
  containment: {
    stepMark: numbered,
    stepPrefix: () => "",
    compactStepper: true,
    markWord: true,
    markFirst: false,
  },
  // the tube itself is drawn in CSS (it fills by state); no glyph inside it
  mad: {
    stepMark: () => "",
    stepPrefix: (n) => `${n} · `,
    compactStepper: false,
    markWord: true,
    markFirst: false,
  },
  pro: { stepMark: numbered, stepPrefix: () => "", compactStepper: false, markWord: false, markFirst: true },
};

/** The row letter of the answer at `index` (A…J): the sent id (toRequest.ts) in upper case. */
export function answerLetter(index: number): string {
  return answerId(index).toUpperCase();
}
