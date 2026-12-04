import type {
  AnswerOption,
  Assessment,
  AssessmentVerdict,
  InspectionReport,
  ProposedQuestion,
  OriginalQuestion,
  StructuralOutcome,
} from "./types";

/**
 * Pure helpers that classify backend values for display. They never change a value and hold no
 * words: every label (tones, dimensions, failure reasons) comes from the theme lexicon, and the
 * underlying backend value is always shown alongside it.
 */
export type Tone = "ok" | "warn" | "bad" | "unknown";

export function assessmentTone(v: AssessmentVerdict): Tone {
  switch (v) {
    case "PASS":
    case "APPROPRIATE":
      return "ok";
    case "CONCERNS":
    case "TOO_EASY":
    case "TOO_DIFFICULT":
      return "warn";
    case "FAIL":
      return "bad";
    case "INSUFFICIENT_BASIS":
      return "unknown";
  }
}

/** The structural outcome's `type` is a fully qualified Kotlin class name; only its suffix is stable. */
export function structuralKind(s: StructuralOutcome | undefined): "valid" | "invalid" | "unknown" {
  if (!s?.type) return "unknown";
  if (/\.Valid$|^Valid$/.test(s.type)) return "valid";
  if (/\.Invalid$|^Invalid$/.test(s.type)) return "invalid";
  return "unknown";
}

/** Counts by tone, for the summary strip. */
export function toneCounts(assessments: Assessment[] | undefined): Record<Tone, number> {
  const out: Record<Tone, number> = { ok: 0, warn: 0, bad: 0, unknown: 0 };
  for (const a of assessments ?? []) out[assessmentTone(a.verdict)] += 1;
  return out;
}

export interface OptionDiffRow {
  id: string;
  original?: AnswerOption;
  proposed?: AnswerOption;
  added: boolean;
  removed: boolean;
  textChanged: boolean;
  correctnessChanged: boolean;
  explanationChanged: boolean;
}

/** Option-by-option comparison, by id, for highlighting. Computed only for display. */
export function diffOptions(original: OriginalQuestion, proposed: ProposedQuestion): OptionDiffRow[] {
  const ids = [...new Set([...original.options.map((o) => o.id), ...proposed.options.map((o) => o.id)])];
  return ids.map((id) => {
    const o = original.options.find((x) => x.id === id);
    const p = proposed.options.find((x) => x.id === id);
    return {
      id,
      original: o,
      proposed: p,
      added: !o && Boolean(p),
      removed: Boolean(o) && !p,
      textChanged: Boolean(o && p) && o!.text !== p!.text,
      correctnessChanged: Boolean(o && p) && o!.isCorrect !== p!.isCorrect,
      explanationChanged: Boolean(o && p) && (o!.explanation ?? "") !== (p!.explanation ?? ""),
    };
  });
}

/** Word-level diff (LCS) between two texts, for highlighting a changed stem or option. */
export type DiffPart = { kind: "same" | "added" | "removed"; text: string };

export function diffWords(before: string, after: string): DiffPart[] {
  const a = before.split(/(\s+)/);
  const b = after.split(/(\s+)/);
  if (a.length * b.length > 400_000) {
    return before === after
      ? [{ kind: "same", text: before }]
      : [
          { kind: "removed", text: before },
          { kind: "added", text: after },
        ];
  }
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      dp[i]![j] = a[i] === b[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
    }
  }
  const out: DiffPart[] = [];
  const push = (kind: DiffPart["kind"], text: string) => {
    const last = out[out.length - 1];
    if (last && last.kind === kind) last.text += text;
    else out.push({ kind, text });
  };
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      push("same", a[i]!);
      i++;
      j++;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      push("removed", a[i]!);
      i++;
    } else {
      push("added", b[j]!);
      j++;
    }
  }
  while (i < a.length) push("removed", a[i++]!);
  while (j < b.length) push("added", b[j++]!);
  return out;
}

/**
 * Share of the longer text that is unchanged (0..1). Below REWRITE_THRESHOLD an inline word diff is
 * noise, so the UI shows the new text whole and marks it as rewritten.
 */
export const REWRITE_THRESHOLD = 0.5;
export function unchangedShare(parts: DiffPart[]): number {
  const same = parts.filter((p) => p.kind === "same").reduce((n, p) => n + p.text.length, 0);
  const before = parts.filter((p) => p.kind !== "added").reduce((n, p) => n + p.text.length, 0);
  const after = parts.filter((p) => p.kind !== "removed").reduce((n, p) => n + p.text.length, 0);
  const longest = Math.max(before, after);
  return longest === 0 ? 1 : same / longest;
}

/** True when the report carries a repair proposal to compare. */
export function hasProposal(r: InspectionReport | undefined): boolean {
  return Boolean(r?.proposal?.question);
}
