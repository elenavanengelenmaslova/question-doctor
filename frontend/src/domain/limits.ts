/**
 * The inspection API's request limits, mirrored for the browser (Req 8.2). One place, each value
 * with the backend line that enforces it. The browser check only saves a round trip: the backend
 * validates again, and its 400 message is shown as-is if the two ever disagree.
 *
 * Sources (paths below `software/`):
 * - RRV = infra/aws/api/src/main/kotlin/nl/vintik/questiondoctor/infra/aws/api/validation/ReviewRequestValidator.kt
 *   (the question part of `POST /v1/inspections`, called unchanged by the inspection validator)
 * - IRV = infra/aws/agent-orchestrator/src/main/kotlin/nl/vintik/questiondoctor/infra/aws/agentorchestrator/InspectionRequestValidator.kt
 *   (the reference-chunk part)
 * - IDS = agent/domain/src/main/kotlin/nl/vintik/questiondoctor/agent/domain/model/Ids.kt
 *
 * The OpenAPI document (`docs/api/openapi.yaml`, schemas `InspectionRequest`, `AnswerOption`,
 * `ExamContext`, `ReferenceChunk`, and the `format` description under `ReviewRequest`) states the
 * same numbers. Its `ReferenceChunk.chunkId` declares only `minLength: 1`; the 64-character limit
 * and the character set below come from the Kotlin code, which is what the API enforces.
 * `tests/validation.test.ts` reads the Kotlin constants and fails if a value here drifts.
 *
 * How the backend measures: question fields are trimmed first and must then be 1..max characters
 * (an optional field, when sent, too). Chunk text and source are NOT trimmed: length is the raw
 * length, and blank text is refused. Chunk ids are matched as sent (no trim). Lengths are UTF-16
 * code units on both sides (Kotlin `String.length`, JS `string.length`).
 *
 * Deliberately not mirrored:
 * - Duplicate answer texts: refused only by the `validate_question_structure` tool
 *   (domain/.../rule/QuestionStructure.kt), not by the request validator. Such a question is
 *   accepted and the agent reports the flaw, which is the product's job.
 * - A request body size: the Kotlin API has none for `/v1/inspections`; the `/api` proxy caps the
 *   body at 512 KB (frontend/server/app.ts MAX_BODY_BYTES), above the largest valid request.
 */
export const LIMITS = {
  /** RRV:51 STEM_MAX, checked trimmed at RRV:101 (blank refused at RRV:98). */
  stemMax: 4000,
  /** RRV:52-53 OPTIONS_MIN / OPTIONS_MAX, checked at RRV:73. */
  optionsMin: 2,
  optionsMax: 10,
  /** RRV:54 OPTION_ID_MAX, checked trimmed at RRV:114; ids unique after trim at RRV:119. */
  optionIdMax: 64,
  /** RRV:55 OPTION_TEXT_MAX, 1..max trimmed at RRV:124. */
  optionTextMax: 2000,
  /** RRV:56 EXPLANATION_MAX, 1..max trimmed when present at RRV:133. */
  explanationMax: 2000,
  /** RRV:157: SINGLE_ANSWER needs exactly one correct option. */
  singleKeys: 1,
  /** RRV:164: MULTIPLE_ANSWER needs `correctCount in 2..3`. */
  multiKeysMin: 2,
  multiKeysMax: 3,
  /** RRV:57-60, each 1..max trimmed when present (boundedFieldError, RRV:182-191). */
  examNameMax: 200,
  examCodeMax: 50,
  objectiveMax: 2000,
  styleGuidelinesMax: 10000,
  /** IRV:29 CHUNKS_MAX, checked at IRV:56. */
  chunksMax: 20,
  /** IRV:30 CHUNK_TEXT_MAX: non-blank, raw length <= max, IRV:71. */
  chunkTextMax: 20000,
  /** IRV:31 CHUNK_SOURCE_MAX: 1..max raw length, not blank, when present, IRV:77. */
  chunkSourceMax: 500,
} as const;

/** IDS:15 `ChunkId.PATTERN`, matched exactly (no trim) at IRV:62; ids unique at IRV:67. */
export const CHUNK_ID = /^[A-Za-z0-9._-]{1,64}$/;
