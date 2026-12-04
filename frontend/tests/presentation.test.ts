import { describe, expect, it } from "vitest";
import {
  assessmentTone,
  diffOptions,
  diffWords,
  REWRITE_THRESHOLD,
  structuralKind,
  unchangedShare,
} from "../src/domain/presentation";
import { fixtures } from "./helpers";

describe("presentation helpers", () => {
  it("keeps INSUFFICIENT_BASIS apart from FAIL and CONCERNS", () => {
    expect(assessmentTone("INSUFFICIENT_BASIS")).toBe("unknown");
    expect(assessmentTone("FAIL")).toBe("bad");
    expect(assessmentTone("CONCERNS")).toBe("warn");
    expect(assessmentTone("TOO_EASY")).toBe("warn");
    expect(assessmentTone("APPROPRIATE")).toBe("ok");
  });

  it("reads the structural outcome from the Kotlin class-name discriminator", () => {
    expect(structuralKind(fixtures.repaired.report!.proposal!.revalidation!.structural)).toBe("valid");
    expect(structuralKind(fixtures.unresolved.report!.proposal!.revalidation!.structural)).toBe("invalid");
    expect(structuralKind(undefined)).toBe("unknown");
  });

  it("diffs words without losing text", () => {
    const parts = diffWords("the quick brown fox", "the slow brown fox");
    expect(
      parts
        .filter((p) => p.kind !== "added")
        .map((p) => p.text)
        .join(""),
    ).toBe("the quick brown fox");
    expect(
      parts
        .filter((p) => p.kind !== "removed")
        .map((p) => p.text)
        .join(""),
    ).toBe("the slow brown fox");
    expect(parts.some((p) => p.kind === "removed" && p.text.includes("quick"))).toBe(true);
  });

  it("treats a mostly rewritten text as a rewrite, a small edit as a diff", () => {
    const r = fixtures.repaired.report!;
    expect(unchangedShare(diffWords(r.original.stem, r.proposal!.question.stem))).toBeLessThan(
      REWRITE_THRESHOLD,
    );
    expect(
      unchangedShare(diffWords("the quick brown fox jumps", "the slow brown fox jumps")),
    ).toBeGreaterThan(REWRITE_THRESHOLD);
    expect(unchangedShare(diffWords("same", "same"))).toBe(1);
  });

  it("marks answer-key changes in a real UNRESOLVED proposal", () => {
    const r = fixtures.unresolved.report!;
    const rows = diffOptions(r.original, r.proposal!.question);
    expect(rows.some((x) => x.correctnessChanged)).toBe(true);
  });
});
