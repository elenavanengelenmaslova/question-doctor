import type { AnswerOption, ExamContext, InspectionRequest, ReferenceChunk } from "../domain/types";
import type { Draft } from "../domain/validation";
import { sessionContext, type ExamSession } from "./examSession";

/**
 * The one place an entry becomes a `POST /v1/inspections` body (Req 8.4, design "Request mapping").
 * Pure: no state, no storage, no theme. Callers pass a draft that `validateDraft` and
 * `validateSession` accepted; the backend validates again either way.
 *
 * | UI                          | request                                                   |
 * |-----------------------------|-----------------------------------------------------------|
 * | question                    | `stem` (trimmed)                                          |
 * | answers, in screen order    | `options[]`: id `a`…`j` by position, `text` trimmed,      |
 * |                             | `isCorrect`, `explanation` trimmed (omitted when blank)   |
 * | Single / Multiple answer    | `format` `SINGLE_ANSWER` / `MULTIPLE_ANSWER`              |
 * | exam preset or Other…       | `examContext.examName`, `examContext.examCode`            |
 * | level                       | `examContext.targetDifficulty`                            |
 * | level Other… text           | `examContext.styleGuidelines` += `Target level: <text>.`  |
 * | style guidelines            | `examContext.styleGuidelines`                             |
 * | learning objective          | `examContext.objective` (trimmed)                         |
 * | reference notes             | `referenceChunks[]` `{ chunkId, text, source? }`          |
 *
 * Omit, don't default: an optional field that is blank is left out, never sent as `""` (the backend
 * refuses a present-but-blank optional field, RRV:133 and RRV:182-191, IRV:77), and an empty
 * `examContext` or chunk list is left out as a whole.
 *
 * Answer ids: the 2-step entry has no id field, so ids are positional letters, as the prototypes
 * label the rows. They are unique, 1 character, and stable for a given order. The draft's own ids
 * are React keys only and are never sent.
 *
 * Chunk text is sent as typed: the backend measures its raw length (IRV:71). Chunk ids are trimmed;
 * the draft gives each note `note-1`, `note-2`, … (useEntry) and validation checks the trimmed id
 * against the backend's pattern.
 *
 * Nothing server-owned is ever set here (model, prompt, tools, limits, temperature, dimensions,
 * session ids) and nothing theme-related: the output has exactly the `InspectionRequest` keys.
 */
export function toRequest(draft: Draft, session: ExamSession): InspectionRequest {
  const request: InspectionRequest = {
    stem: draft.stem.trim(),
    options: draft.options.map(toOption),
    format: draft.format,
  };
  const examContext = toExamContext(draft, session);
  if (examContext) request.examContext = examContext;
  const chunks = draft.chunks.map(toChunk);
  if (chunks.length) request.referenceChunks = chunks;
  return request;
}

const ANSWER_LETTERS = "abcdefghij";

/** The sent id of the answer at `index`: `a`…`j` (the API allows at most 10 answers). */
export function answerId(index: number): string {
  return ANSWER_LETTERS[index] ?? `o${index + 1}`;
}

function toOption(o: Draft["options"][number], index: number): AnswerOption {
  const option: AnswerOption = { id: answerId(index), text: o.text.trim(), isCorrect: o.isCorrect };
  const explanation = o.explanation.trim();
  if (explanation) option.explanation = explanation;
  return option;
}

/** The session's part (already trimmed and blank-free) plus the question's learning objective. */
function toExamContext(draft: Draft, session: ExamSession): ExamContext | undefined {
  const context: ExamContext = { ...sessionContext(session) };
  const objective = draft.objective.trim();
  if (objective) context.objective = objective;
  return Object.keys(context).length ? context : undefined;
}

function toChunk(c: Draft["chunks"][number]): ReferenceChunk {
  const chunk: ReferenceChunk = { chunkId: c.chunkId.trim(), text: c.text };
  const source = c.source.trim();
  if (source) chunk.source = source;
  return chunk;
}
