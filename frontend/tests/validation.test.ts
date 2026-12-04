import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CHUNK_ID, LIMITS } from "../src/domain/limits";
import { emptyDraft, errorsOfStep, stepOfField, validateDraft, type Draft } from "../src/domain/validation";
import { SAMPLES } from "../src/samples/samples";
import { fill, LEXICON } from "../src/themes/lexicon";

const M = LEXICON.pro;
const v = (d: Draft) => validateDraft(d, M);
const x = (n: number) => "x".repeat(n);

function valid(): Draft {
  const d = emptyDraft();
  d.stem = "Which service stores objects?";
  d.options = d.options.map((o, i) => ({ ...o, text: `Option ${i}`, isCorrect: i === 0 }));
  return d;
}

/** One field changed on an otherwise valid draft. */
const withDraft = (change: (d: Draft) => void) => {
  const d = valid();
  change(d);
  return v(d);
};

describe("LIMITS are the backend's own values (drift guard)", () => {
  const software = resolve(__dirname, "../../software");
  const rrv = readFileSync(
    `${software}/infra/aws/api/src/main/kotlin/nl/vintik/questiondoctor/infra/aws/api/validation/ReviewRequestValidator.kt`,
    "utf8",
  );
  const irv = readFileSync(
    `${software}/infra/aws/agent-orchestrator/src/main/kotlin/nl/vintik/questiondoctor/infra/aws/agentorchestrator/InspectionRequestValidator.kt`,
    "utf8",
  );
  const ids = readFileSync(
    `${software}/agent/domain/src/main/kotlin/nl/vintik/questiondoctor/agent/domain/model/Ids.kt`,
    "utf8",
  );
  const constant = (src: string, name: string) => {
    const m = src.match(new RegExp(`const val ${name} = ([0-9_]+)`));
    if (!m) throw new Error(`${name} not found`);
    return Number(m[1]!.replace(/_/g, ""));
  };

  it.each([
    ["STEM_MAX", LIMITS.stemMax],
    ["OPTIONS_MIN", LIMITS.optionsMin],
    ["OPTIONS_MAX", LIMITS.optionsMax],
    ["OPTION_ID_MAX", LIMITS.optionIdMax],
    ["OPTION_TEXT_MAX", LIMITS.optionTextMax],
    ["EXPLANATION_MAX", LIMITS.explanationMax],
    ["EXAM_NAME_MAX", LIMITS.examNameMax],
    ["EXAM_CODE_MAX", LIMITS.examCodeMax],
    ["OBJECTIVE_MAX", LIMITS.objectiveMax],
    ["STYLE_GUIDELINES_MAX", LIMITS.styleGuidelinesMax],
  ])("ReviewRequestValidator %s = %d", (name, value) => {
    expect(constant(rrv, name)).toBe(value);
  });

  it.each([
    ["CHUNKS_MAX", LIMITS.chunksMax],
    ["CHUNK_TEXT_MAX", LIMITS.chunkTextMax],
    ["CHUNK_SOURCE_MAX", LIMITS.chunkSourceMax],
  ])("InspectionRequestValidator %s = %d", (name, value) => {
    expect(constant(irv, name)).toBe(value);
  });

  it("correct-answer rules and the chunk id pattern", () => {
    expect(rrv).toMatch(/SINGLE_ANSWER ->\s+if \(correctCount != 1\)/);
    expect(rrv).toMatch(/MULTIPLE_ANSWER ->\s+if \(correctCount !in 2\.\.3\)/);
    expect([LIMITS.singleKeys, LIMITS.multiKeysMin, LIMITS.multiKeysMax]).toEqual([1, 2, 3]);
    const pattern = ids.match(/const val PATTERN = "([^"]+)"/)![1]!;
    expect(CHUNK_ID.source).toBe(`^${pattern}$`);
  });
});

describe("validateDraft: every limit at the boundary", () => {
  it("accepts a valid question and every shipped sample", () => {
    expect(v(valid())).toEqual({});
    for (const s of SAMPLES) expect(v(s.draft), s.id).toEqual({});
  });

  it("stem: required, at most 4000 characters after trimming", () => {
    expect(withDraft((d) => (d.stem = "   ")).stem).toBe(M.errEmptyQuestion);
    expect(withDraft((d) => (d.stem = x(4000))).stem).toBeUndefined();
    expect(withDraft((d) => (d.stem = `  ${x(4000)}  `)).stem).toBeUndefined();
    expect(withDraft((d) => (d.stem = x(4001))).stem).toBe(fill(M.errStemTooLong, { max: 4000 }));
  });

  it("2 to 10 answers", () => {
    const row = (i: number) => ({ id: `o${i}`, text: `Answer ${i}`, isCorrect: i === 0, explanation: "" });
    const rows = (n: number) => Array.from({ length: n }, (_, i) => row(i));
    const count = fill(M.errOptionCount, { min: 2, max: 10 });
    expect(withDraft((d) => (d.options = rows(1))).options).toBe(count);
    expect(withDraft((d) => (d.options = rows(2))).options).toBeUndefined();
    expect(withDraft((d) => (d.options = rows(10))).options).toBeUndefined();
    expect(withDraft((d) => (d.options = rows(11))).options).toBe(count);
  });

  it("at least two written answers; then every row needs text", () => {
    const one = withDraft((d) => d.options.forEach((o, i) => (o.text = i === 0 ? "A" : "")));
    expect(one.options).toBe(M.errTooFewAnswers);
    expect(one["options.1.text"]).toBeUndefined(); // the list-level message says it
    const two = withDraft((d) => (d.options[3]!.text = "  "));
    expect(two.options).toBeUndefined();
    expect(two["options.3.text"]).toBe(M.errAnswerMissing);
  });

  it("answer text and explanation: at most 2000 characters after trimming", () => {
    expect(withDraft((d) => (d.options[0]!.text = ` ${x(2000)} `))["options.0.text"]).toBeUndefined();
    expect(withDraft((d) => (d.options[0]!.text = x(2001)))["options.0.text"]).toBe(
      fill(M.errTooLong, { max: 2000 }),
    );
    expect(withDraft((d) => (d.options[1]!.explanation = x(2000)))["options.1.explanation"]).toBeUndefined();
    expect(withDraft((d) => (d.options[1]!.explanation = x(2001)))["options.1.explanation"]).toBe(
      fill(M.errTooLong, { max: 2000 }),
    );
  });

  it("draft answer ids are React keys only: never validated (the sent ids are positional, toRequest.ts)", () => {
    const e = withDraft((d) => {
      d.options[0]!.id = " ";
      d.options[1]!.id = d.options[2]!.id;
      d.options[3]!.id = x(65);
    });
    expect(Object.keys(e).filter((k) => k.endsWith(".id"))).toEqual([]);
  });

  it("single answer: exactly one key", () => {
    const keys = (n: number) => withDraft((d) => d.options.forEach((o, i) => (o.isCorrect = i < n))).options;
    expect(keys(0)).toBe(M.errOneKey);
    expect(keys(1)).toBeUndefined();
    expect(keys(2)).toBe(M.errOneKey);
  });

  it("multiple answer: two or three keys", () => {
    const keys = (n: number) =>
      withDraft((d) => {
        d.format = "MULTIPLE_ANSWER";
        d.options.forEach((o, i) => (o.isCorrect = i < n));
      }).options;
    expect(keys(1)).toBe(M.errTwoKeys);
    expect(keys(2)).toBeUndefined();
    expect(keys(3)).toBeUndefined();
    expect(keys(4)).toBe(M.errTooManyKeys);
  });

  // exam name, code and style guidelines: tests/examSession.test.ts (they belong to the session)
  it.each([["objective", 2000]] as const)("%s: at most %d characters after trimming", (field, max) => {
    expect(withDraft((d) => (d[field] = ` ${x(max)} `))[field]).toBeUndefined();
    expect(withDraft((d) => (d[field] = x(max + 1)))[field]).toBe(fill(M.errTooLong, { max }));
  });

  describe("reference notes", () => {
    const note = (i: number, text = "Some text.") => ({ chunkId: `note-${i}`, text, source: "" });
    const notes = (n: number) => Array.from({ length: n }, (_, i) => note(i + 1));

    it("at most 20", () => {
      expect(withDraft((d) => (d.chunks = notes(20))).chunks).toBeUndefined();
      expect(withDraft((d) => (d.chunks = notes(21))).chunks).toBe(fill(M.errNoteCount, { max: 20 }));
    });

    it("text: not blank, at most 20000 characters counted raw (the backend does not trim it)", () => {
      expect(withDraft((d) => (d.chunks = [note(1, " \n ")]))["chunks.0.text"]).toBe(M.errNoteTextMissing);
      expect(withDraft((d) => (d.chunks = [note(1, `${x(19999)} `)]))["chunks.0.text"]).toBeUndefined();
      expect(withDraft((d) => (d.chunks = [note(1, `${x(19999)}  `)]))["chunks.0.text"]).toBe(
        fill(M.errTooLong, { max: 20000 }),
      );
    });

    it("ids: 1–64 of A-Z a-z 0-9 . _ -, unique", () => {
      const id = (chunkId: string) =>
        withDraft((d) => (d.chunks = [{ ...note(1), chunkId }]))["chunks.0.chunkId"];
      expect(id(x(64))).toBeUndefined();
      expect(id("a.b_c-D9")).toBeUndefined();
      expect(id(x(65))).toBe(M.errNoteId);
      expect(id("")).toBe(M.errNoteId);
      expect(id("has space")).toBe(M.errNoteId);
      expect(withDraft((d) => (d.chunks = [note(1), note(1)]))["chunks.1.chunkId"]).toBe(
        M.errNoteIdDuplicate,
      );
    });

    it("source: at most 500 characters", () => {
      const source = (s: string) =>
        withDraft((d) => (d.chunks = [{ ...note(1), source: s }]))["chunks.0.source"];
      expect(source(x(500))).toBeUndefined();
      expect(source(x(501))).toBe(fill(M.errTooLong, { max: 500 }));
    });
  });

  it("speaks the active theme's words", () => {
    const d = emptyDraft();
    expect(validateDraft(d, LEXICON.containment).stem).toBe(LEXICON.containment.errEmptyQuestion);
    expect(validateDraft(d, LEXICON.mad).stem).toBe(LEXICON.mad.errEmptyQuestion);
    expect(LEXICON.mad.errEmptyQuestion).not.toBe(LEXICON.pro.errEmptyQuestion);
  });

  it("splits errors by step: the stem is step 1, everything else step 2", () => {
    const e = v(emptyDraft());
    expect(stepOfField("stem")).toBe(1);
    expect(stepOfField("options.0.text")).toBe(2);
    expect(Object.keys(errorsOfStep(e, 1))).toEqual(["stem"]);
    expect(Object.keys(errorsOfStep(e, 2))).toEqual(["options"]);
  });
});
