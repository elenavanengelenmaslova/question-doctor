import { fill, type Lexicon } from "../themes/lexicon";
import { CHUNK_ID, LIMITS } from "./limits";
import type { RequestFormat } from "./types";

export { CHUNK_ID, LIMITS } from "./limits";

/**
 * Client-side validation with the inspection API's own limits (domain/limits.ts, each with its
 * backend source). It only saves a round trip: the backend validates again and its 400 message is
 * shown as-is if it disagrees. Messages come from the lexicon (Req 7.1): the four the prototypes
 * show per theme, the rest shared and plain.
 */

/** The editable form state. Strings stay raw until submit so the user's typing is never altered. */
export interface DraftOption {
  id: string;
  text: string;
  isCorrect: boolean;
  explanation: string;
}

export interface DraftChunk {
  chunkId: string;
  text: string;
  source: string;
}

/**
 * One question. The exam name, code, level and style guidelines are not here: they belong to the
 * exam session (entry/examSession.ts), which outlives a sent question. The learning objective and
 * the reference notes are per question ("+ Extra for this question" in the prototypes).
 */
export interface Draft {
  stem: string;
  format: RequestFormat;
  options: DraftOption[];
  objective: string;
  chunks: DraftChunk[];
}

/** Field path → message. Paths: `stem`, `options`, `options.2.text`, `chunks.0.chunkId`, ... */
export type FieldErrors = Record<string, string>;

/** The lexicon entries validation speaks with (every theme's `L` has them). */
export type ValidationMessages = Pick<
  Lexicon,
  | "errEmptyQuestion"
  | "errTooFewAnswers"
  | "errOneKey"
  | "errTwoKeys"
  | "errTooManyKeys"
  | "errStemTooLong"
  | "errOptionCount"
  | "errAnswerMissing"
  | "errTooLong"
  | "errNoteCount"
  | "errNoteId"
  | "errNoteIdDuplicate"
  | "errNoteTextMissing"
>;

/** The two entry steps (Req 8.1): 1 = question and format, 2 = answers and extras. */
export type EntryStep = 1 | 2;

/**
 * Which step a field's error belongs to. The exam session's fields (`session.*`) sit in the side
 * panel, not in a step; they are checked with step 2 because that is where the question is sent.
 */
export function stepOfField(path: string): EntryStep {
  return path === "stem" ? 1 : 2;
}

/** The errors of one step only. */
export function errorsOfStep(errors: FieldErrors, step: EntryStep): FieldErrors {
  return Object.fromEntries(Object.entries(errors).filter(([path]) => stepOfField(path) === step));
}

const OPTION_LETTERS = "abcdefghij";

export function emptyDraft(): Draft {
  return {
    stem: "",
    format: "SINGLE_ANSWER",
    options: [0, 1, 2, 3].map((i) => ({
      id: OPTION_LETTERS[i]!,
      text: "",
      isCorrect: false,
      explanation: "",
    })),
    objective: "",
    chunks: [],
  };
}

export function nextOptionId(options: DraftOption[]): string {
  const used = new Set(options.map((o) => o.id));
  return [...OPTION_LETTERS].find((l) => !used.has(l)) ?? `o${options.length + 1}`;
}

/** The backend trims question fields before measuring them (domain/limits.ts). */
function tooLong(value: string, max: number): boolean {
  return value.trim().length > max;
}

export function validateDraft(d: Draft, m: ValidationMessages): FieldErrors {
  const e: FieldErrors = {};
  const max = (template: string, n: number) => fill(template, { max: n });

  // step 1: the question
  const stem = d.stem.trim();
  if (!stem) e.stem = m.errEmptyQuestion;
  else if (stem.length > LIMITS.stemMax) e.stem = max(m.errStemTooLong, LIMITS.stemMax);

  // step 2: the answers. Each row is sent, so each needs text; a row's own error is shown once two
  // answers are written (before that the list-level "too few answers" says it).
  const filled = d.options.filter((o) => o.text.trim()).length;
  if (d.options.length < LIMITS.optionsMin || d.options.length > LIMITS.optionsMax) {
    e.options = fill(m.errOptionCount, { min: LIMITS.optionsMin, max: LIMITS.optionsMax });
  } else if (filled < LIMITS.optionsMin) {
    e.options = m.errTooFewAnswers;
  }
  // The sent answer ids are positional letters (entry/toRequest.ts), unique and 1 character by
  // construction, so the draft's own ids (React keys) are not validated.
  d.options.forEach((o, i) => {
    if (!o.text.trim()) {
      if (filled >= LIMITS.optionsMin) e[`options.${i}.text`] = m.errAnswerMissing;
    } else if (tooLong(o.text, LIMITS.optionTextMax)) {
      e[`options.${i}.text`] = max(m.errTooLong, LIMITS.optionTextMax);
    }
    if (tooLong(o.explanation, LIMITS.explanationMax)) {
      e[`options.${i}.explanation`] = max(m.errTooLong, LIMITS.explanationMax);
    }
  });

  const keys = d.options.filter((o) => o.isCorrect).length;
  if (!e.options) {
    if (d.format === "SINGLE_ANSWER" && keys !== LIMITS.singleKeys) e.options = m.errOneKey;
    if (d.format === "MULTIPLE_ANSWER" && keys < LIMITS.multiKeysMin) e.options = m.errTwoKeys;
    if (d.format === "MULTIPLE_ANSWER" && keys > LIMITS.multiKeysMax) e.options = m.errTooManyKeys;
  }

  // step 2: the extras for this question (the exam session is validated in entry/examSession.ts)
  if (tooLong(d.objective, LIMITS.objectiveMax)) e.objective = max(m.errTooLong, LIMITS.objectiveMax);

  // Chunk ids and sources are checked as entry/toRequest.ts sends them (trimmed); chunk text is sent raw,
  // so its raw length counts, as on the backend.
  if (d.chunks.length > LIMITS.chunksMax) e.chunks = max(m.errNoteCount, LIMITS.chunksMax);
  const chunkIds = new Set<string>();
  d.chunks.forEach((c, i) => {
    const id = c.chunkId.trim();
    if (!CHUNK_ID.test(id)) e[`chunks.${i}.chunkId`] = m.errNoteId;
    else if (chunkIds.has(id)) e[`chunks.${i}.chunkId`] = m.errNoteIdDuplicate;
    chunkIds.add(id);
    if (!c.text.trim()) e[`chunks.${i}.text`] = m.errNoteTextMissing;
    else if (c.text.length > LIMITS.chunkTextMax)
      e[`chunks.${i}.text`] = max(m.errTooLong, LIMITS.chunkTextMax);
    if (c.source.trim().length > LIMITS.chunkSourceMax) {
      e[`chunks.${i}.source`] = max(m.errTooLong, LIMITS.chunkSourceMax);
    }
  });
  return e;
}
