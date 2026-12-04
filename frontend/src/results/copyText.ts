import type { ProposedQuestion } from "../domain/types";

/** The two plain markers of the copied text (lexicon: `copyCorrectMark`, `copyExplanation`). */
export interface CopyMarks {
  correct: string;
  explanation: string;
}

/**
 * The complete proposed question as plain text for "Copy corrected question" (Req 9.4). Pure.
 *
 * Format (the prototypes' `stem`, blank line, `A. text (correct)` lines, plus each explanation):
 *
 *     <stem>
 *
 *     A. <text> (correct)
 *        Explanation: <explanation>
 *     B. <text>
 *
 * - Letters follow the options' order (A…J), not the backend's option ids, so no internal id leaks
 *   into the pasted text. The same marker is used for every correct answer, single or multiple.
 * - Only the proposal is rendered: never the original, citations, ids or verdicts.
 * - Text is copied as the backend returned it (trimmed at the ends only); blank explanations are left out.
 */
export function correctedQuestionText(question: ProposedQuestion, marks: CopyMarks): string {
  const lines = question.options.flatMap((o, i) => {
    const letter = String.fromCharCode(65 + i);
    const head = `${letter}. ${o.text.trim()}${o.isCorrect ? ` ${marks.correct}` : ""}`;
    const ex = o.explanation?.trim();
    return ex ? [head, `   ${marks.explanation} ${ex}`] : [head];
  });
  return `${question.stem.trim()}\n\n${lines.join("\n")}`;
}
