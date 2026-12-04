import {
  assessmentTone,
  diffOptions,
  structuralKind,
  type OptionDiffRow,
  type Tone,
} from "../domain/presentation";
import type {
  AnswerOption,
  AssessmentVerdict,
  EvidenceBasis,
  FailureReason,
  FinalVerdict,
  InspectionReport,
  InspectionStatus,
  InspectionStatusResponse,
  OriginalQuestion,
  ProposedQuestion,
  ReviewDimension,
  SecurityFinding,
  StopReason,
} from "../domain/types";

/**
 * The results view model: the stored inspection report (GET /v1/inspections/{id}, COMPLETED) shaped
 * for the hero, the answer-key card and the four tabs. Pure: no words (those come from the lexicon),
 * no React, no network.
 *
 * Honesty rules it keeps (product steering):
 * - the verdict is the backend's value, passed through; nothing here computes or upgrades it;
 * - the original question is the report's own object, returned unchanged next to any proposal;
 * - citations are exactly the ones the report carries (already filtered by the backend's ledger);
 * - an INSUFFICIENT_BASIS (or unknown-basis) assessment never shows a high confidence;
 * - unknown enum values become `code: "unknown"` with the raw value kept, never a crash.
 *
 * Backend sources: InspectionReport.kt, RepairProposal.kt, QuestionDiff.kt, Finding.kt (agent domain),
 * ReviewReport.kt (inherited domain), QuestionDiffer.kt (the computed diff's targets),
 * InspectionApiHandler.statusBody (which fields each status carries). The API omits defaults, so an
 * absent `attempts`, `diff`, `changes`, `unresolvedFindings` or `securityFindings` means the Kotlin
 * default (0 / empty).
 */

export const DIMENSION_ORDER: readonly ReviewDimension[] = [
  "FACTUAL_CORRECTNESS",
  "CLARITY_AND_AMBIGUITY",
  "ANSWER_AND_DISTRACTOR_QUALITY",
  "DIFFICULTY_APPROPRIATENESS",
  "EXAM_STYLE_ALIGNMENT",
  "LEARNING_OBJECTIVE_ALIGNMENT",
  "REFERENCE_MATERIAL_SUPPORT",
];
const FINAL_VERDICTS: readonly FinalVerdict[] = ["REPAIRED", "UNRESOLVED", "REVIEW_ONLY"];
const ASSESSMENT_VERDICTS: readonly AssessmentVerdict[] = [
  "PASS",
  "CONCERNS",
  "FAIL",
  "TOO_EASY",
  "APPROPRIATE",
  "TOO_DIFFICULT",
  "INSUFFICIENT_BASIS",
];
const BASES: readonly EvidenceBasis[] = ["SUPPLIED_GUIDELINES", "MODEL_KNOWLEDGE", "INSUFFICIENT_BASIS"];
const STATUSES: readonly InspectionStatus[] = ["ACCEPTED", "RUNNING", "COMPLETED", "FAILED"];
const FAILURE_REASONS: readonly FailureReason[] = [
  "INVALID_ARGUMENTS",
  "NOT_FOUND",
  "TIMEOUT",
  "INTERNAL",
  "DENIED",
];
const STOP_REASONS: readonly StopReason[] = ["END_TURN", "MAX_ITERATIONS", "MAX_TOKENS", "TIMEOUT", "ERROR"];
type SecurityKind = SecurityFinding["kind"];
const SECURITY_KINDS: readonly SecurityKind[] = [
  "PROMPT_ATTACK_DETECTED",
  "SENSITIVE_OUTPUT_DETECTED",
  "SENSITIVE_OUTPUT_WITHHELD",
  "SCREENING_UNAVAILABLE",
  "FREE_TEXT_TRUNCATED",
];
const DEPTHS = ["RECALL", "UNDERSTANDING", "APPLICATION", "ANALYSIS"] as const;

/** Mirrors `Assessment.HIGH_CONFIDENCE` (software/domain ReviewReport.kt). */
export const HIGH_CONFIDENCE = 0.5;
/** Longest "read more" summary; a longer first sentence is cut at a word boundary. */
export const SUMMARY_MAX = 200;
/** Prefix of the runner's fixed kill-switch finding (InspectionRunner.FEATURE_UNAVAILABLE). */
export const FEATURE_UNAVAILABLE_PREFIX = "FEATURE_UNAVAILABLE:";

/** A backend enum value: `code` is the known value or "unknown"; `raw` is what the backend sent. */
export interface Coded<T extends string> {
  code: T | "unknown";
  raw: string;
}

function coded<T extends string>(allowed: readonly T[], value: unknown): Coded<T> {
  const raw = typeof value === "string" ? value : "";
  return { code: (allowed as readonly string[]).includes(raw) ? (raw as T) : "unknown", raw };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/* ---------- read more ---------- */

export interface ReadMore {
  /** First sentence (up to the first `.`, `!` or `?` followed by a space or the end), at most SUMMARY_MAX. */
  summary: string;
  /** The whole text, trimmed. */
  full: string;
  /** True when the summary does not already show the whole text. */
  hasMore: boolean;
}

/** The "read more" split of the prototypes. Exported so narrated text can be split the same way. */
export function splitReadMore(text: unknown): ReadMore {
  const full = str(text).trim();
  const first = /^[\s\S]*?[.!?](?=\s|$)/.exec(full);
  let summary = first ? first[0] : full;
  if (summary.length > SUMMARY_MAX) {
    const cut = summary.slice(0, SUMMARY_MAX);
    const space = cut.lastIndexOf(" ");
    summary = `${(space > SUMMARY_MAX / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
  }
  return { summary, full, hasMore: summary !== full };
}

/* ---------- assessments ---------- */

export interface ConfidenceView {
  /** 0–100, only when the backend sent a valid confidence that may be shown. */
  percent?: number;
  /** True when a confidence was sent but is not shown, because the basis cannot back a high one. */
  withheld: boolean;
}

function confidenceView(
  value: unknown,
  basis: Coded<EvidenceBasis>,
  verdict: Coded<AssessmentVerdict>,
): ConfidenceView {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1)
    return { withheld: false };
  const backed = basis.code === "SUPPLIED_GUIDELINES" || basis.code === "MODEL_KNOWLEDGE";
  if ((!backed || verdict.code === "INSUFFICIENT_BASIS") && value >= HIGH_CONFIDENCE)
    return { withheld: true };
  return { percent: Math.round(value * 100), withheld: false };
}

export interface TextItem {
  text: ReadMore;
  /** The narrator's item id for this text (server/narrator.ts explanationItems), when it narrates it. */
  narrationId?: string;
}

export interface AssessmentView {
  dimension: Coded<ReviewDimension>;
  verdict: Coded<AssessmentVerdict>;
  tone: Tone;
  basis: Coded<EvidenceBasis>;
  /** MODEL_KNOWLEDGE: label it as a model judgment, not a verified fact. */
  modelJudgment: boolean;
  confidence: ConfidenceView;
  depthOfKnowledge: Coded<(typeof DEPTHS)[number]> | undefined;
  explanation: TextItem;
  suggestions: TextItem[];
}

export interface DimensionView extends AssessmentView {
  /** The same dimension in the proposal's re-check, as the backend reported it. */
  after?: AssessmentView;
}

function assessmentView(a: Record<string, unknown>, prefix: "review" | "reval"): AssessmentView {
  const dimension = coded(DIMENSION_ORDER, a.dimension);
  const verdict = coded(ASSESSMENT_VERDICTS, a.verdict);
  const basis = coded(BASES, a.evidenceBasis);
  const dimId = dimension.raw || "unknown";
  return {
    dimension,
    verdict,
    tone: verdict.code === "unknown" ? "unknown" : assessmentTone(verdict.code),
    basis,
    modelJudgment: basis.code === "MODEL_KNOWLEDGE",
    confidence: confidenceView(a.confidence, basis, verdict),
    depthOfKnowledge: a.depthOfKnowledge === undefined ? undefined : coded(DEPTHS, a.depthOfKnowledge),
    explanation: { text: splitReadMore(a.explanation), narrationId: `${prefix}.${dimId}` },
    suggestions:
      prefix === "review"
        ? list(a.suggestions).map((s, i) => ({
            text: splitReadMore(isObject(s) ? s.message : undefined),
            narrationId: `review.${dimId}.s${i}`,
          }))
        : list(a.suggestions).map((s) => ({ text: splitReadMore(isObject(s) ? s.message : undefined) })),
  };
}

/** Stable order: the backend's dimension order, unknown dimensions after it in report order. */
function ordered(assessments: unknown, prefix: "review" | "reval"): AssessmentView[] {
  const rank = (d: Coded<ReviewDimension>) =>
    d.code === "unknown" ? DIMENSION_ORDER.length : DIMENSION_ORDER.indexOf(d.code);
  return list(assessments)
    .filter(isObject)
    .map((a, index) => ({ view: assessmentView(a, prefix), index }))
    .sort((x, y) => rank(x.view.dimension) - rank(y.view.dimension) || x.index - y.index)
    .map((x) => x.view);
}

/* ---------- answer key and diff ---------- */

export interface KeySide {
  /** Ids of the options marked correct, in option order. */
  ids: string[];
  texts: string[];
}

export interface KeyChangeView {
  original: KeySide;
  /** Present only when the report has a proposal. */
  proposed?: KeySide;
  /** True when the set of correct option ids differs between the original and the proposal. */
  changed: boolean;
  /** Targets in the backend's computed diff that touch the answer key. */
  diffTargets: string[];
}

function keySide(options: AnswerOption[]): KeySide {
  const correct = options.filter((o) => o.isCorrect === true);
  return { ids: correct.map((o) => o.id), texts: correct.map((o) => o.text) };
}

const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && [...a].sort().join("\u0000") === [...b].sort().join("\u0000");

export type DiffKind =
  | "correctness"
  | "optionAdded"
  | "optionRemoved"
  | "format"
  | "stem"
  | "optionText"
  | "order"
  | "explanation"
  | "other";

export interface DiffEntry {
  target: string;
  what: string;
  kind: DiffKind;
  optionId?: string;
  /** True when this entry changes which options are correct. */
  affectsKey: boolean;
}

/**
 * Importance of a computed diff entry for the headline: anything that changes the answer key first,
 * then the format, the stem, option texts, the option order, and explanations last.
 */
const KIND_RANK: Record<DiffKind, number> = {
  correctness: 0,
  optionRemoved: 1,
  optionAdded: 1,
  format: 2,
  stem: 3,
  optionText: 4,
  order: 5,
  explanation: 6,
  other: 7,
};

/** Classifies a target of QuestionDiffer (`stem`, `format`, `option:<id>[:text|:isCorrect|:explanation]`, `options:order`). */
function diffEntry(
  c: Record<string, unknown>,
  original: AnswerOption[],
  proposed: AnswerOption[],
): DiffEntry {
  const target = str(c.target);
  const what = str(c.what);
  const field = /^option:(.+):(text|isCorrect|explanation)$/.exec(target);
  const whole = /^option:(.+)$/.exec(target);
  const correctIn = (opts: AnswerOption[], id: string) =>
    opts.some((o) => o.id === id && o.isCorrect === true);
  if (target === "stem") return { target, what, kind: "stem", affectsKey: false };
  if (target === "format") return { target, what, kind: "format", affectsKey: false };
  if (target === "options:order") return { target, what, kind: "order", affectsKey: false };
  if (field) {
    const optionId = field[1]!;
    const kind: DiffKind =
      field[2] === "isCorrect" ? "correctness" : field[2] === "text" ? "optionText" : "explanation";
    return { target, what, kind, optionId, affectsKey: kind === "correctness" };
  }
  if (whole) {
    const optionId = whole[1]!;
    const inOriginal = original.some((o) => o.id === optionId);
    const inProposed = proposed.some((o) => o.id === optionId);
    if (inOriginal && !inProposed)
      return { target, what, kind: "optionRemoved", optionId, affectsKey: correctIn(original, optionId) };
    if (!inOriginal && inProposed)
      return { target, what, kind: "optionAdded", optionId, affectsKey: correctIn(proposed, optionId) };
  }
  return { target, what, kind: "other", affectsKey: false };
}

/** The most important computed diff entry: key-affecting first, then by kind, then by report order. */
export function headlineOf(entries: DiffEntry[]): DiffEntry | undefined {
  const score = (e: DiffEntry) => (e.affectsKey ? -1 : KIND_RANK[e.kind]);
  let best: DiffEntry | undefined;
  for (const e of entries) if (!best || score(e) < score(best)) best = e;
  return best;
}

/* ---------- fix, evidence ---------- */

export interface ChangeItem {
  target: string;
  what: TextItem;
  why?: TextItem;
}

export interface RevalidationView {
  structural: "valid" | "invalid" | "unknown";
  violations: { code: string; message: string }[];
  /** The backend's `complete` flag (structure checked and the review ran to the end); "unknown" if absent. */
  complete: boolean | "unknown";
  assessments: AssessmentView[];
  /** Re-check assessments in the "ok" tone, out of `assessments.length`. A count, not a verdict. */
  clear: number;
}

export interface FixView {
  proposalId: string;
  /** The complete proposed question, as the backend returned it. */
  question: ProposedQuestion;
  stemChanged: boolean;
  optionRows: OptionDiffRow[];
  /** The backend's computed diff (report `diff`, else the proposal's), in report order. */
  computedDiff: DiffEntry[];
  headline?: DiffEntry;
  /** The change list to show: the agent's stated changes when it gave any, else the computed diff. */
  changes: { source: "agent" | "computed"; items: ChangeItem[] };
  revalidation?: RevalidationView;
}

export interface FindingView {
  dimension?: Coded<ReviewDimension>;
  text: TextItem;
  /** As the backend recorded it; "unknown" when it did not say. */
  resolved: boolean | "unknown";
  reason: string;
  featureUnavailable: boolean;
}

export interface CitationView {
  chunkId: string;
  supports: TextItem;
}

export interface EvidenceView {
  /** Exactly the report's citations (the backend ledger keeps only retrieved chunks). */
  citations: CitationView[];
  findings: FindingView[];
  screening: { kind: Coded<SecurityKind>; source: string }[];
}

export interface HeroView {
  verdict: Coded<FinalVerdict>;
  /** Repair attempts; the Kotlin default 0 when omitted, undefined when the value is malformed. */
  attempts: number | undefined;
  recheck?: {
    structural: RevalidationView["structural"];
    complete: RevalidationView["complete"];
    clear: number;
    total: number;
  };
  citedCount: number;
  /** The runner's kill-switch finding is present: no inspection was performed. */
  featureUnavailable: boolean;
}

export interface ReportView {
  kind: "report";
  inspectionId: string;
  hero: HeroView;
  keyChange: KeyChangeView;
  /** The report's original question object, unchanged. */
  original: OriginalQuestion;
  /** One entry per reviewed dimension, in DIMENSION_ORDER; used by Overview tiles and Findings accordions. */
  dimensions: DimensionView[];
  fix?: FixView;
  evidence: EvidenceView;
  counts: { findings: number; changes: number; evidence: number };
}

export type ResultsView =
  | ReportView
  | {
      kind: "failed";
      inspectionId: string;
      failureReason: Coded<FailureReason>;
      stopReason?: Coded<StopReason>;
    }
  /** COMPLETED without a usable report (a kill-switch run stores none; or the report is malformed). */
  | { kind: "no-report"; inspectionId: string; reason: "absent" | "malformed" }
  | { kind: "pending"; inspectionId: string; status: Coded<InspectionStatus> };

function isQuestion(q: unknown): q is { stem: string; options: AnswerOption[] } {
  return (
    isObject(q) &&
    typeof q.stem === "string" &&
    Array.isArray(q.options) &&
    q.options.every((o) => isObject(o) && typeof o.id === "string" && typeof o.text === "string")
  );
}

function attemptsOf(v: unknown): number | undefined {
  if (v === undefined) return 0;
  return typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : undefined;
}

function fixView(report: InspectionReport, original: OriginalQuestion): FixView | undefined {
  const proposal: unknown = report.proposal;
  if (!isObject(proposal) || !isQuestion(proposal.question)) return undefined;
  const question = proposal.question as ProposedQuestion;
  const diffSource =
    isObject(report.diff) && list(report.diff.changes).length > 0 ? report.diff : proposal.diff;
  const computedDiff = list(isObject(diffSource) ? diffSource.changes : undefined)
    .filter(isObject)
    .map((c) => diffEntry(c, original.options, question.options));
  const stated = list(report.changes).filter(isObject);
  const changes: FixView["changes"] =
    stated.length > 0
      ? {
          source: "agent",
          items: stated.map((c, i) => ({
            target: str(c.target),
            what: { text: splitReadMore(c.what), narrationId: `change.${i}.what` },
            why: str(c.why) ? { text: splitReadMore(c.why), narrationId: `change.${i}.why` } : undefined,
          })),
        }
      : {
          source: "computed",
          items: computedDiff.map((e) => ({ target: e.target, what: { text: splitReadMore(e.what) } })),
        };
  const rv = proposal.revalidation;
  let revalidation: RevalidationView | undefined;
  if (isObject(rv)) {
    const assessments = ordered(isObject(rv.review) ? rv.review.assessments : undefined, "reval");
    revalidation = {
      structural: structuralKind(isObject(rv.structural) ? (rv.structural as { type: string }) : undefined),
      violations: list(isObject(rv.structural) ? rv.structural.violations : undefined)
        .filter(isObject)
        .map((v) => ({ code: str(v.code), message: str(v.message) })),
      complete: typeof rv.complete === "boolean" ? rv.complete : "unknown",
      assessments,
      clear: assessments.filter((a) => a.tone === "ok").length,
    };
  }
  return {
    proposalId: str(proposal.proposalId),
    question,
    stemChanged: original.stem !== question.stem,
    optionRows: diffOptions(original, question),
    computedDiff,
    headline: headlineOf(computedDiff),
    changes,
    revalidation,
  };
}

/** Shapes one stored report. Returns undefined when the report lacks the original question. */
export function reportView(inspectionId: string, report: InspectionReport): ReportView | undefined {
  if (!isObject(report) || !isQuestion(report.original)) return undefined;
  const original = report.original;
  const fix = fixView(report, original);
  const after = fix?.revalidation?.assessments ?? [];
  const dimensions: DimensionView[] = ordered(
    isObject(report.review) ? report.review.assessments : undefined,
    "review",
  ).map((a) => ({ ...a, after: after.find((x) => x.dimension.raw === a.dimension.raw) }));
  const citations: CitationView[] = list(isObject(report.proposal) ? report.proposal.citations : undefined)
    .filter(
      (c): c is Record<string, unknown> => isObject(c) && typeof c.chunkId === "string" && c.chunkId !== "",
    )
    .map((c, i) => ({
      chunkId: c.chunkId as string,
      supports: { text: splitReadMore(c.supports), narrationId: `citation.${i}` },
    }));
  const findings: FindingView[] = list(report.unresolvedFindings).flatMap((f, i) =>
    isObject(f)
      ? [
          {
            dimension: f.dimension == null ? undefined : coded(DIMENSION_ORDER, f.dimension),
            text: { text: splitReadMore(f.finding), narrationId: `unresolved.${i}` },
            resolved: typeof f.resolved === "boolean" ? f.resolved : ("unknown" as const),
            reason: str(f.reason),
            featureUnavailable: str(f.finding).startsWith(FEATURE_UNAVAILABLE_PREFIX),
          },
        ]
      : [],
  );
  const screening = list(report.securityFindings)
    .filter(isObject)
    .map((s) => ({ kind: coded(SECURITY_KINDS, s.kind), source: str(s.source) }));
  const originalKey = keySide(original.options);
  const proposedKey = fix ? keySide(fix.question.options) : undefined;
  const rv = fix?.revalidation;
  return {
    kind: "report",
    inspectionId,
    hero: {
      verdict: coded(FINAL_VERDICTS, report.verdict),
      attempts: attemptsOf(report.attempts),
      recheck: rv && {
        structural: rv.structural,
        complete: rv.complete,
        clear: rv.clear,
        total: rv.assessments.length,
      },
      citedCount: citations.length,
      featureUnavailable: findings.some((f) => f.featureUnavailable),
    },
    keyChange: {
      original: originalKey,
      proposed: proposedKey,
      changed: proposedKey ? !sameSet(originalKey.ids, proposedKey.ids) : false,
      diffTargets: (fix?.computedDiff ?? []).filter((e) => e.affectsKey).map((e) => e.target),
    },
    original,
    dimensions,
    fix,
    evidence: { citations, findings, screening },
    counts: {
      findings: dimensions.length,
      changes: fix?.changes.items.length ?? 0,
      evidence: citations.length + findings.length + screening.length,
    },
  };
}

/** Shapes a status response of any status. Never throws on a schema-valid (or partly malformed) body. */
export function toResultsView(response: InspectionStatusResponse): ResultsView {
  const inspectionId = str(response?.inspectionId);
  const status = coded(STATUSES, response?.status);
  if (status.code === "FAILED") {
    return {
      kind: "failed",
      inspectionId,
      failureReason: coded(FAILURE_REASONS, response.failureReason),
      stopReason: response.stopReason === undefined ? undefined : coded(STOP_REASONS, response.stopReason),
    };
  }
  if (status.code !== "COMPLETED") return { kind: "pending", inspectionId, status };
  if (response.report === undefined || response.report === null)
    return { kind: "no-report", inspectionId, reason: "absent" };
  return (
    reportView(inspectionId, response.report) ?? { kind: "no-report", inspectionId, reason: "malformed" }
  );
}
