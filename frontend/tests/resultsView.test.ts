import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { InspectionReport, InspectionStatusResponse } from "../src/domain/types";
import {
  DIMENSION_ORDER,
  HIGH_CONFIDENCE,
  SUMMARY_MAX,
  splitReadMore,
  toResultsView,
  type ReportView,
} from "../src/results/resultsView";
import { useResultsView } from "../src/results/useResultsView";
import { fixtures } from "./helpers";
import liveRepaired from "./fixtures/live-repaired.json";

/*
 * Fixtures: repaired.json, unresolved.json, review-only.json and live-repaired.json are real stored
 * GET /v1/inspections responses (see each file's `_provenance`). failed.json is contract-shaped
 * (hand-made per docs/api/openapi.yaml). Every other report below is hand-made in the test and
 * follows InspectionReport.kt.
 */
const live = liveRepaired as unknown as InspectionStatusResponse;

function asReport(r: InspectionStatusResponse): ReportView {
  const v = toResultsView(r);
  if (v.kind !== "report") throw new Error(`expected a report view, got ${v.kind}`);
  return v;
}

const completed = (report: unknown): InspectionStatusResponse =>
  ({
    inspectionId: "hand-made-0000000000000000000000",
    status: "COMPLETED",
    report,
  }) as InspectionStatusResponse;

const baseOriginal = () => ({
  stem: "Which option is right?",
  options: [
    { id: "a", text: "First", isCorrect: true },
    { id: "b", text: "Second", isCorrect: false },
  ],
  format: "MULTIPLE_CHOICE",
});

describe("toResultsView on real stored reports, one per verdict", () => {
  it("REPAIRED with a key swap (live run): verdict as given, key c → a, citation as given", () => {
    const v = asReport(live);
    expect(v.hero.verdict).toEqual({ code: "REPAIRED", raw: "REPAIRED" });
    expect(v.keyChange.original).toEqual({ ids: ["c"], texts: [expect.stringContaining("classification")] });
    expect(v.keyChange.proposed?.ids).toEqual(["a"]);
    expect(v.keyChange.changed).toBe(true);
    expect(v.keyChange.diffTargets).toEqual(["option:a:isCorrect", "option:c:isCorrect"]);
    expect(v.fix?.headline?.target).toBe("option:a:isCorrect");
    expect(v.evidence.citations.map((c) => c.chunkId)).toEqual(["nlp-tasks"]);
    expect(v.hero.citedCount).toBe(1);
    expect(v.hero.attempts).toBe(1);
    expect(v.hero.recheck).toEqual({ structural: "valid", complete: true, clear: 5, total: 5 });
    expect(v.fix?.changes.source).toBe("agent");
    expect(v.fix?.changes.items[0]?.what.narrationId).toBe("change.0.what");
  });

  it("REPAIRED without a key change (CAL2-008): headline is the stem, no citations invented", () => {
    const v = asReport(fixtures.repaired);
    expect(v.hero.verdict.code).toBe("REPAIRED");
    expect(v.keyChange.changed).toBe(false);
    expect(v.keyChange.original.ids).toEqual(["b"]);
    expect(v.keyChange.proposed?.ids).toEqual(["b"]);
    expect(v.keyChange.diffTargets).toEqual([]);
    expect(v.fix?.headline).toMatchObject({ target: "stem", kind: "stem" });
    expect(v.evidence.citations).toEqual([]);
    expect(v.hero.citedCount).toBe(0);
    // The agent-reported finding is shown as recorded, even on REPAIRED.
    expect(v.evidence.findings).toHaveLength(1);
    expect(v.evidence.findings[0]).toMatchObject({ resolved: false, reason: "agent-reported" });
  });

  it("UNRESOLVED with a proposal (CAL2-016): invalid re-check, budget exhausted, findings as recorded", () => {
    const v = asReport(fixtures.unresolved);
    expect(v.hero.verdict.code).toBe("UNRESOLVED");
    expect(v.hero.attempts).toBe(3);
    expect(v.fix).toBeDefined();
    expect(v.fix?.revalidation).toMatchObject({ structural: "invalid", complete: false, assessments: [] });
    expect(v.fix?.revalidation?.violations.map((x) => x.code)).toEqual(["MULTIPLE_CHOICE_NOT_ONE_CORRECT"]);
    expect(v.hero.recheck).toEqual({ structural: "invalid", complete: false, clear: 0, total: 0 });
    expect(v.keyChange.original.ids).toEqual(["c"]);
    expect(v.keyChange.proposed?.ids).toEqual(["a", "c"]);
    expect(v.keyChange.changed).toBe(true);
    expect(v.fix?.headline?.target).toBe("option:a:isCorrect");
    const removed = v.fix?.computedDiff.find((e) => e.target === "option:d");
    expect(removed).toMatchObject({ kind: "optionRemoved", optionId: "d", affectsKey: false });
    expect(v.evidence.findings.map((f) => f.resolved)).toEqual([false, false, false]);
    expect(v.evidence.citations.map((c) => c.chunkId)).toEqual(["billing-notes"]);
    expect(v.dimensions.at(-1)?.dimension.code).toBe("LEARNING_OBJECTIVE_ALIGNMENT");
  });

  it("REVIEW_ONLY (CAL3-40): no fix, no proposed key, omitted attempts read as the Kotlin default 0", () => {
    const v = asReport(fixtures.reviewOnly);
    expect(v.hero.verdict.code).toBe("REVIEW_ONLY");
    expect(v.fix).toBeUndefined();
    expect(v.keyChange).toEqual({
      original: { ids: ["a"], texts: [expect.any(String)] },
      changed: false,
      diffTargets: [],
    });
    expect(v.hero.attempts).toBe(0);
    expect(v.hero.recheck).toBeUndefined();
    expect(v.evidence).toEqual({ citations: [], findings: [], screening: [] });
    expect(v.counts).toEqual({ findings: 5, changes: 0, evidence: 0 });
  });

  it("FAILED (contract-shaped): failure reason and stop reason, no verdict", () => {
    expect(toResultsView(fixtures.failed)).toEqual({
      kind: "failed",
      inspectionId: fixtures.failed.inspectionId,
      failureReason: { code: "TIMEOUT", raw: "TIMEOUT" },
      stopReason: { code: "TIMEOUT", raw: "TIMEOUT" },
    });
  });
});

describe("other status shapes", () => {
  it("COMPLETED without a report (the kill-switch path stores none) is no-report, not a verdict", () => {
    expect(toResultsView({ inspectionId: "x", status: "COMPLETED" })).toEqual({
      kind: "no-report",
      inspectionId: "x",
      reason: "absent",
    });
  });
  it("a report without the original question is malformed, never filled in", () => {
    expect(toResultsView(completed({ verdict: "REPAIRED" }))).toMatchObject({
      kind: "no-report",
      reason: "malformed",
    });
  });
  it("RUNNING is pending; an unknown status is pending with the raw value kept", () => {
    expect(toResultsView({ inspectionId: "x", status: "RUNNING" })).toMatchObject({
      kind: "pending",
      status: { code: "RUNNING" },
    });
    expect(toResultsView({ inspectionId: "x", status: "PAUSED" as never })).toMatchObject({
      kind: "pending",
      status: { code: "unknown", raw: "PAUSED" },
    });
  });
  it("the kill-switch finding, if a report carries it, is flagged and the verdict stays as given", () => {
    const v = asReport(
      completed({
        verdict: "UNRESOLVED",
        original: baseOriginal(),
        unresolvedFindings: [
          {
            finding: "FEATURE_UNAVAILABLE: AI review is disabled; no inspection was performed.",
            resolved: false,
            reason: "The AI_REVIEW_ENABLED kill switch is off.",
          },
        ],
      }),
    );
    expect(v.hero.featureUnavailable).toBe(true);
    expect(v.hero.verdict.code).toBe("UNRESOLVED");
    expect(v.dimensions).toEqual([]);
  });
});

describe("honesty rules", () => {
  it("returns the original question object unchanged next to the proposal", () => {
    for (const r of [live, fixtures.repaired, fixtures.unresolved, fixtures.reviewOnly]) {
      const before = structuredClone(r.report);
      const v = asReport(r);
      expect(v.original).toBe(r.report!.original);
      expect(r.report).toEqual(before);
    }
  });

  it("never shows a high confidence for INSUFFICIENT_BASIS or an unknown basis", () => {
    const a = (evidenceBasis: string, confidence: number, verdict = "CONCERNS") => ({
      dimension: "FACTUAL_CORRECTNESS",
      verdict,
      explanation: "x.",
      evidenceBasis,
      confidence,
    });
    const conf = (x: ReturnType<typeof a>) =>
      asReport(completed({ verdict: "REVIEW_ONLY", original: baseOriginal(), review: { assessments: [x] } }))
        .dimensions[0]!.confidence;
    expect(conf(a("INSUFFICIENT_BASIS", 0.9))).toEqual({ withheld: true });
    expect(conf(a("INSUFFICIENT_BASIS", HIGH_CONFIDENCE))).toEqual({ withheld: true });
    expect(conf(a("INSUFFICIENT_BASIS", 0.3))).toEqual({ percent: 30, withheld: false });
    expect(conf(a("VIBES", 0.9))).toEqual({ withheld: true });
    expect(conf(a("MODEL_KNOWLEDGE", 0.8, "INSUFFICIENT_BASIS"))).toEqual({ withheld: true });
    expect(conf(a("MODEL_KNOWLEDGE", 0.9))).toEqual({ percent: 90, withheld: false });
    expect(conf(a("MODEL_KNOWLEDGE", 7))).toEqual({ withheld: false });
  });

  it("labels MODEL_KNOWLEDGE as a model judgment and SUPPLIED_GUIDELINES as not", () => {
    const v = asReport(fixtures.repaired);
    const style = v.dimensions.find((d) => d.dimension.code === "EXAM_STYLE_ALIGNMENT")!;
    const facts = v.dimensions.find((d) => d.dimension.code === "FACTUAL_CORRECTNESS")!;
    expect(style).toMatchObject({ modelJudgment: false, basis: { code: "SUPPLIED_GUIDELINES" } });
    expect(facts).toMatchObject({ modelJudgment: true, basis: { code: "MODEL_KNOWLEDGE" } });
  });

  it("shows citations only as the report gives them; malformed ones are dropped, none added", () => {
    const v = asReport(
      completed({
        verdict: "UNRESOLVED",
        original: baseOriginal(),
        proposal: {
          proposalId: "p",
          question: { ...baseOriginal(), stem: "Changed?" },
          diff: { changes: [] },
          citations: [{ chunkId: "c-1", supports: "Says so." }, { supports: "no id" }, "junk"],
        },
      }),
    );
    expect(v.evidence.citations).toEqual([
      { chunkId: "c-1", supports: { text: splitReadMore("Says so."), narrationId: "citation.0" } },
    ]);
  });
});

describe("ordering, read more, missing fields, unknown enums", () => {
  it("orders dimensions by the backend order, unknown dimensions last in report order", () => {
    const mk = (dimension: string) => ({
      dimension,
      verdict: "PASS",
      explanation: "Fine.",
      evidenceBasis: "MODEL_KNOWLEDGE",
    });
    const v = asReport(
      completed({
        verdict: "REVIEW_ONLY",
        original: baseOriginal(),
        review: {
          assessments: [
            mk("NEW_DIM_B"),
            mk("EXAM_STYLE_ALIGNMENT"),
            mk("NEW_DIM_A"),
            mk("FACTUAL_CORRECTNESS"),
            mk("CLARITY_AND_AMBIGUITY"),
          ],
        },
      }),
    );
    expect(v.dimensions.map((d) => d.dimension.raw)).toEqual([
      "FACTUAL_CORRECTNESS",
      "CLARITY_AND_AMBIGUITY",
      "EXAM_STYLE_ALIGNMENT",
      "NEW_DIM_B",
      "NEW_DIM_A",
    ]);
    expect(v.dimensions[3]?.dimension.code).toBe("unknown");
  });

  it("splits read more at the first sentence end, keeping decimals and capping long sentences", () => {
    expect(splitReadMore("One. Two.")).toEqual({ summary: "One.", full: "One. Two.", hasMore: true });
    expect(splitReadMore("Only one.")).toEqual({ summary: "Only one.", full: "Only one.", hasMore: false });
    expect(splitReadMore("Confidence 0.9 is high. More.").summary).toBe("Confidence 0.9 is high.");
    expect(splitReadMore("  no end  ")).toEqual({ summary: "no end", full: "no end", hasMore: false });
    const long = splitReadMore(`${"word ".repeat(80)}end. Next.`);
    expect(long.summary.length).toBeLessThanOrEqual(SUMMARY_MAX + 1);
    expect(long.summary.endsWith("…")).toBe(true);
    expect(long.hasMore).toBe(true);
    expect(splitReadMore(undefined)).toEqual({ summary: "", full: "", hasMore: false });
  });

  it("tolerates a proposal without revalidation, citations or diff, and a report without a review", () => {
    const v = asReport(
      completed({
        verdict: "UNRESOLVED",
        original: baseOriginal(),
        proposal: { proposalId: "p", question: { ...baseOriginal(), format: "MULTIPLE_CHOICE" } },
      }),
    );
    expect(v.dimensions).toEqual([]);
    expect(v.fix).toMatchObject({
      revalidation: undefined,
      computedDiff: [],
      headline: undefined,
      changes: { source: "computed", items: [] },
    });
    expect(v.hero.recheck).toBeUndefined();
    expect(v.evidence.citations).toEqual([]);
  });

  it("an UNRESOLVED report without a proposal has no fix and no proposed key", () => {
    const v = asReport(completed({ verdict: "UNRESOLVED", original: baseOriginal(), attempts: 2 }));
    expect(v.fix).toBeUndefined();
    expect(v.keyChange.proposed).toBeUndefined();
    expect(v.hero.attempts).toBe(2);
  });

  it("maps unknown enum values to a safe unknown code with the raw value kept", () => {
    const v = asReport(
      completed({
        verdict: "MAYBE",
        original: baseOriginal(),
        review: {
          assessments: [
            {
              dimension: "FACTUAL_CORRECTNESS",
              verdict: "WOBBLY",
              explanation: "Hm.",
              evidenceBasis: "VIBES",
              depthOfKnowledge: "DEEP",
            },
          ],
        },
        unresolvedFindings: [{ dimension: "NEW_DIM", finding: "f.", resolved: "perhaps", reason: "r" }],
        securityFindings: [{ kind: "NEW_KIND", source: "question" }],
        attempts: -1,
      }),
    );
    expect(v.hero.verdict).toEqual({ code: "unknown", raw: "MAYBE" });
    expect(v.dimensions[0]).toMatchObject({
      verdict: { code: "unknown", raw: "WOBBLY" },
      tone: "unknown",
      basis: { code: "unknown", raw: "VIBES" },
      modelJudgment: false,
      depthOfKnowledge: { code: "unknown", raw: "DEEP" },
    });
    expect(v.evidence.findings[0]).toMatchObject({
      dimension: { code: "unknown", raw: "NEW_DIM" },
      resolved: "unknown",
    });
    expect(v.evidence.screening).toEqual([
      { kind: { code: "unknown", raw: "NEW_KIND" }, source: "question" },
    ]);
    expect(v.hero.attempts).toBeUndefined();
  });
});

/* ---------- seeded property-style test (no new dependencies) ---------- */

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generator(seed: number) {
  const rnd = mulberry32(seed);
  const int = (n: number) => Math.floor(rnd() * n);
  const pick = <T>(xs: readonly T[]): T => xs[int(xs.length)]!;
  const maybe = <T>(f: () => T): T | undefined => (rnd() < 0.5 ? f() : undefined);
  const words = ["alpha", "beta.", "gamma!", "0.5", "delta?", "e.g.", "  ", "zeta"];
  const text = () => Array.from({ length: 1 + int(30) }, () => pick(words)).join(" ");
  const ids = "abcdefghij".split("");
  const options = () => {
    const n = 2 + int(9);
    return ids.slice(0, n).map((id) => ({
      id,
      text: `${text()} ${id}`,
      isCorrect: rnd() < 0.4,
      ...(rnd() < 0.5 ? { explanation: text() } : {}),
    }));
  };
  const assessment = () => {
    const evidenceBasis = pick(["SUPPLIED_GUIDELINES", "MODEL_KNOWLEDGE", "INSUFFICIENT_BASIS"] as const);
    const confidence = maybe(() => Math.round(rnd() * 100) / 100);
    return {
      dimension: pick(DIMENSION_ORDER),
      verdict: pick([
        "PASS",
        "CONCERNS",
        "FAIL",
        "TOO_EASY",
        "APPROPRIATE",
        "TOO_DIFFICULT",
        "INSUFFICIENT_BASIS",
      ] as const),
      explanation: text(),
      evidenceBasis,
      ...(maybe(() => true)
        ? { suggestions: Array.from({ length: int(3) }, () => ({ message: text() })) }
        : {}),
      ...(confidence === undefined
        ? {}
        : { confidence: evidenceBasis === "INSUFFICIENT_BASIS" ? Math.min(confidence, 0.49) : confidence }),
    };
  };
  const review = () => ({ assessments: Array.from({ length: int(8) }, assessment) });
  const targets = [
    "stem",
    "format",
    "options:order",
    "option:a",
    "option:b:text",
    "option:c:isCorrect",
    "option:d:explanation",
  ];
  const diff = () => ({
    changes: Array.from({ length: int(6) }, () => ({ target: pick(targets), what: text(), why: "" })),
  });
  return (): InspectionReport => {
    const original = {
      stem: text(),
      options: options(),
      format: pick(["MULTIPLE_CHOICE", "MULTIPLE_RESPONSE"] as const),
    };
    const verdict = pick(["REPAIRED", "UNRESOLVED", "REVIEW_ONLY"] as const);
    const proposal =
      verdict !== "REVIEW_ONLY" && rnd() < 0.8
        ? {
            proposalId: `p${int(1000)}`,
            question: {
              stem: rnd() < 0.5 ? original.stem : text(),
              options: options(),
              format: original.format,
            },
            diff: diff(),
            ...(rnd() < 0.6
              ? {
                  citations: Array.from({ length: int(4) }, (_, i) => ({
                    chunkId: `note-${i + 1}`,
                    supports: text(),
                  })),
                }
              : {}),
            ...(rnd() < 0.7
              ? {
                  revalidation: {
                    structural:
                      rnd() < 0.7
                        ? { type: "nl.vintik.questiondoctor.agent.domain.model.StructuralOutcome.Valid" }
                        : {
                            type: "nl.vintik.questiondoctor.agent.domain.model.StructuralOutcome.Invalid",
                            violations: [{ code: "TOO_FEW_OPTIONS", message: text() }],
                          },
                    ...(rnd() < 0.7 ? { review: review() } : {}),
                    complete: rnd() < 0.5,
                  },
                }
              : {}),
          }
        : undefined;
    return {
      verdict,
      ...(rnd() < 0.9 ? { review: review() } : {}),
      original,
      ...(proposal ? { proposal } : {}),
      ...(proposal && rnd() < 0.7 ? { diff: diff() } : {}),
      ...(rnd() < 0.5 ? { changes: diff().changes.map((c) => ({ ...c, why: maybe(text) ?? "" })) } : {}),
      ...(rnd() < 0.5
        ? {
            unresolvedFindings: Array.from({ length: int(4) }, () => ({
              finding: text(),
              resolved: rnd() < 0.3,
              reason: text(),
            })),
          }
        : {}),
      ...(rnd() < 0.3
        ? { securityFindings: [{ kind: "PROMPT_ATTACK_DETECTED" as const, source: `chunk:${int(5)}` }] }
        : {}),
      ...(rnd() < 0.8 ? { attempts: int(4) } : {}),
    } as InspectionReport;
  };
}

describe("property: any schema-valid report maps without throwing and never upgrades the verdict", () => {
  it("holds for 500 seeded reports", () => {
    const seed = 20261204;
    const next = generator(seed);
    for (let i = 0; i < 500; i++) {
      const report = next();
      const snapshot = structuredClone(report);
      let v: ReturnType<typeof toResultsView>;
      try {
        v = toResultsView(completed(report));
      } catch (e) {
        throw new Error(`seed ${seed}, case ${i} threw: ${String(e)}`, { cause: e });
      }
      const ctx = `seed ${seed}, case ${i}`;
      expect(v.kind, ctx).toBe("report");
      const view = v as ReportView;
      expect(view.hero.verdict, ctx).toEqual({ code: report.verdict, raw: report.verdict });
      expect(view.original, ctx).toBe(report.original);
      expect(report, ctx).toEqual(snapshot);
      expect(
        view.evidence.citations.map((c) => c.chunkId),
        ctx,
      ).toEqual((report.proposal?.citations ?? []).map((c) => c.chunkId));
      expect(view.fix === undefined, ctx).toBe(report.proposal === undefined);
      const ranks = view.dimensions.map((d) => DIMENSION_ORDER.indexOf(d.dimension.code as never));
      expect(ranks, ctx).toEqual([...ranks].sort((a, b) => a - b));
      for (const d of [...view.dimensions, ...(view.fix?.revalidation?.assessments ?? [])]) {
        if (d.basis.code === "INSUFFICIENT_BASIS" && d.confidence.percent !== undefined) {
          expect(d.confidence.percent, ctx).toBeLessThan(HIGH_CONFIDENCE * 100);
        }
      }
    }
  });
});

describe("useResultsView", () => {
  it("memoises on the response object and is undefined without one", () => {
    const { result, rerender } = renderHook(({ r }: { r?: InspectionStatusResponse }) => useResultsView(r), {
      initialProps: { r: live as InspectionStatusResponse | undefined },
    });
    const first = result.current;
    expect(first?.kind).toBe("report");
    rerender({ r: live });
    expect(result.current).toBe(first);
    rerender({ r: undefined });
    expect(result.current).toBeUndefined();
  });
});
