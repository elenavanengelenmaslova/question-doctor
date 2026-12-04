/**
 * The QuestionDoctor inspection API contract, mirrored from docs/api/openapi.yaml. These types are
 * the only domain model the UI has; every theme renders exactly these values. Optional fields stay
 * optional: the backend omits absent values rather than sending null.
 */

export type RequestFormat = "SINGLE_ANSWER" | "MULTIPLE_ANSWER";
export type StoredFormat = "MULTIPLE_CHOICE" | "MULTIPLE_RESPONSE";
export type DifficultyLevel = "FOUNDATIONAL" | "ASSOCIATE" | "PROFESSIONAL" | "EXPERT";

export interface AnswerOption {
  id: string;
  text: string;
  isCorrect: boolean;
  explanation?: string;
}

export interface ExamContext {
  examName?: string;
  examCode?: string;
  targetDifficulty?: DifficultyLevel;
  objective?: string;
  styleGuidelines?: string;
  referenceMaterial?: string[];
}

export interface ReferenceChunk {
  chunkId: string;
  text: string;
  source?: string;
}

export interface InspectionRequest {
  stem: string;
  options: AnswerOption[];
  format: RequestFormat;
  examContext?: ExamContext;
  referenceChunks?: ReferenceChunk[];
}

export type InspectionStatus = "ACCEPTED" | "RUNNING" | "COMPLETED" | "FAILED";
export type FailureReason = "INVALID_ARGUMENTS" | "NOT_FOUND" | "TIMEOUT" | "INTERNAL" | "DENIED";
export type StopReason = "END_TURN" | "MAX_ITERATIONS" | "MAX_TOKENS" | "TIMEOUT" | "ERROR";
export type FinalVerdict = "REPAIRED" | "UNRESOLVED" | "REVIEW_ONLY";

export type ReviewDimension =
  | "FACTUAL_CORRECTNESS"
  | "CLARITY_AND_AMBIGUITY"
  | "ANSWER_AND_DISTRACTOR_QUALITY"
  | "DIFFICULTY_APPROPRIATENESS"
  | "EXAM_STYLE_ALIGNMENT"
  | "LEARNING_OBJECTIVE_ALIGNMENT"
  | "REFERENCE_MATERIAL_SUPPORT";

export type AssessmentVerdict =
  "PASS" | "CONCERNS" | "FAIL" | "TOO_EASY" | "APPROPRIATE" | "TOO_DIFFICULT" | "INSUFFICIENT_BASIS";

export type EvidenceBasis = "SUPPLIED_GUIDELINES" | "MODEL_KNOWLEDGE" | "INSUFFICIENT_BASIS";

export interface Assessment {
  dimension: ReviewDimension;
  verdict: AssessmentVerdict;
  explanation: string;
  suggestions?: { message: string }[];
  evidenceBasis: EvidenceBasis;
  confidence?: number;
  depthOfKnowledge?: "RECALL" | "UNDERSTANDING" | "APPLICATION" | "ANALYSIS";
}

export interface ReviewReport {
  assessments: Assessment[];
}

export interface OriginalQuestion {
  stem: string;
  options: AnswerOption[];
  format: StoredFormat;
  examContext?: ExamContext;
}

export interface ProposedQuestion {
  stem: string;
  options: AnswerOption[];
  format: StoredFormat;
}

export interface QuestionChange {
  target: string;
  what: string;
  why: string;
}

export interface QuestionDiff {
  changes: QuestionChange[];
}

export interface EvidenceCitation {
  chunkId: string;
  supports: string;
}

/**
 * The structural outcome is a polymorphic Kotlin value. Its `type` discriminator is the fully
 * qualified class name (for example `...StructuralOutcome.Valid`), so only the suffix is stable.
 */
export interface StructuralOutcome {
  type: string;
  violations?: { code: string; message: string }[];
}

export interface RevalidationResult {
  structural: StructuralOutcome;
  review?: ReviewReport;
  complete: boolean;
}

export interface RepairProposal {
  proposalId: string;
  question: ProposedQuestion;
  diff: QuestionDiff;
  citations?: EvidenceCitation[];
  revalidation?: RevalidationResult;
}

export interface Finding {
  dimension?: ReviewDimension;
  finding: string;
  resolved: boolean;
  reason: string;
}

export interface SecurityFinding {
  kind:
    | "PROMPT_ATTACK_DETECTED"
    | "SENSITIVE_OUTPUT_DETECTED"
    | "SENSITIVE_OUTPUT_WITHHELD"
    | "SCREENING_UNAVAILABLE"
    | "FREE_TEXT_TRUNCATED";
  source: string;
}

export interface InspectionReport {
  verdict: FinalVerdict;
  review?: ReviewReport;
  original: OriginalQuestion;
  proposal?: RepairProposal;
  diff?: QuestionDiff;
  changes?: QuestionChange[];
  unresolvedFindings?: Finding[];
  securityFindings?: SecurityFinding[];
  attempts: number;
}

export interface InspectionStatusResponse {
  inspectionId: string;
  status: InspectionStatus;
  report?: InspectionReport;
  failureReason?: FailureReason;
  sessionId?: string;
  stopReason?: StopReason;
}

export interface InspectionAcceptedResponse {
  inspectionId: string;
  status: "ACCEPTED";
}

export interface ErrorResponse {
  error: string;
}
