import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CHUNK_ID, LIMITS } from "../src/domain/limits";
import type { InspectionRequest } from "../src/domain/types";
import { emptyDraft, validateDraft, type Draft } from "../src/domain/validation";
import {
  EXAM_PRESETS,
  emptySession,
  LEVELS,
  OTHER,
  validateSession,
  type ExamSession,
} from "../src/entry/examSession";
import { answerId, toRequest } from "../src/entry/toRequest";
import { SAMPLES } from "../src/samples/samples";
import { LEXICON } from "../src/themes/lexicon";

/** Task 3.3 (Req 8.4): the entry → `POST /v1/inspections` mapping (design "Request mapping"). */

const M = LEXICON.pro;
const session = (patch: Partial<ExamSession> = {}): ExamSession => ({ ...emptySession(), ...patch });

function valid(patch: Partial<Draft> = {}): Draft {
  const d = emptyDraft();
  d.stem = "Which service stores objects?";
  d.options = d.options.map((o, i) => ({ ...o, text: `Option ${i}`, isCorrect: i === 0 }));
  return { ...d, ...patch };
}

/**
 * A TypeScript mirror of what the backend accepts, written against the request (not the draft):
 * RRV.validate (ReviewRequestValidator.kt:65-82, options :97-142, keys :144-169, exam context
 * :176-200 with boundedFieldError) and IRV.validateChunks (InspectionRequestValidator.kt:52-82).
 * Returns the first problem, or null when the backend would accept the body.
 */
function backendRejects(r: InspectionRequest): string | null {
  const bounded = (name: string, v: unknown, max: number) =>
    v !== undefined && (typeof v !== "string" || !v.trim() || v.trim().length > max) ? name : null;
  if (r.format !== "SINGLE_ANSWER" && r.format !== "MULTIPLE_ANSWER") return "format";
  const stem = r.stem?.trim();
  if (!stem || stem.length > LIMITS.stemMax) return "stem";
  if (r.options.length < LIMITS.optionsMin || r.options.length > LIMITS.optionsMax) return "options";
  const ids = new Set<string>();
  for (const o of r.options) {
    const id = o.id?.trim();
    if (!id || id.length > LIMITS.optionIdMax || ids.has(id)) return `option id ${o.id}`;
    ids.add(id);
    const text = o.text?.trim();
    if (!text || text.length > LIMITS.optionTextMax) return "option text";
    if (bounded("explanation", o.explanation, LIMITS.explanationMax)) return "explanation";
    if (typeof o.isCorrect !== "boolean") return "isCorrect";
  }
  const keys = r.options.filter((o) => o.isCorrect).length;
  if (r.format === "SINGLE_ANSWER" && keys !== 1) return "single key count";
  if (r.format === "MULTIPLE_ANSWER" && (keys < 2 || keys > 3)) return "multiple key count";
  const c = r.examContext;
  if (c) {
    const problem =
      bounded("examName", c.examName, LIMITS.examNameMax) ??
      bounded("examCode", c.examCode, LIMITS.examCodeMax) ??
      bounded("objective", c.objective, LIMITS.objectiveMax) ??
      bounded("styleGuidelines", c.styleGuidelines, LIMITS.styleGuidelinesMax);
    if (problem) return problem;
    if (c.targetDifficulty !== undefined && !LEVELS.includes(c.targetDifficulty)) return "targetDifficulty";
  }
  const chunks = r.referenceChunks ?? [];
  if (chunks.length > LIMITS.chunksMax) return "chunk count";
  const chunkIds = new Set<string>();
  for (const ch of chunks) {
    if (!CHUNK_ID.test(ch.chunkId) || chunkIds.has(ch.chunkId)) return `chunk id ${ch.chunkId}`;
    chunkIds.add(ch.chunkId);
    if (!ch.text.trim() || ch.text.length > LIMITS.chunkTextMax) return "chunk text";
    if (ch.source !== undefined && (!ch.source.trim() || ch.source.length > LIMITS.chunkSourceMax))
      return "chunk source";
  }
  return null;
}

/** Every key at any depth (array items included). */
function allKeys(v: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) v.forEach((x) => allKeys(x, out));
  else if (v && typeof v === "object")
    for (const [k, x] of Object.entries(v)) {
      out.add(k);
      allKeys(x, out);
    }
  return out;
}

/**
 * The `properties` keys of one schema in docs/api/openapi.yaml (`components.schemas.<name>`).
 * No YAML parser is a dependency, so this reads the file's fixed indentation: schemas at 4 spaces,
 * `properties:` at 6, property names at 8. It fails loudly if the layout changes.
 */
function openApiProperties(name: string): string[] {
  const lines = readFileSync(resolve(__dirname, "../../docs/api/openapi.yaml"), "utf8").split("\n");
  const start = lines.indexOf(`    ${name}:`);
  if (start < 0) throw new Error(`schema ${name} not found in openapi.yaml`);
  const end = lines.findIndex((l, i) => i > start && /^ {4}\S/.test(l));
  const block = lines.slice(start + 1, end < 0 ? undefined : end);
  const props = block.indexOf("      properties:");
  if (props < 0) throw new Error(`schema ${name} has no properties block`);
  const keys: string[] = [];
  for (const l of block.slice(props + 1)) {
    if (/^ {0,6}\S/.test(l)) break;
    const m = /^ {8}([A-Za-z0-9_]+):/.exec(l);
    if (m) keys.push(m[1]!);
  }
  return keys;
}

describe("toRequest: the mapping table", () => {
  it("maps every UI field to its request field", () => {
    const draft: Draft = {
      stem: "  Which service stores objects?\n",
      format: "MULTIPLE_ANSWER",
      options: [
        { id: "a", text: " Amazon S3 ", isCorrect: true, explanation: " Object storage. " },
        { id: "b", text: "Amazon EBS", isCorrect: false, explanation: "" },
        { id: "c", text: "Amazon S3 Glacier", isCorrect: true, explanation: "  " },
      ],
      objective: " Domain 1: storage ",
      chunks: [{ chunkId: " note-1 ", text: "  S3 stores objects.  ", source: " AWS docs " }],
    };
    const exam = session({
      preset: "SAA-C03",
      level: OTHER,
      levelText: "Grade 10",
      styleGuidelines: " Scenario based. ",
    });
    expect(toRequest(draft, exam)).toStrictEqual({
      stem: "Which service stores objects?",
      options: [
        { id: "a", text: "Amazon S3", isCorrect: true, explanation: "Object storage." },
        { id: "b", text: "Amazon EBS", isCorrect: false },
        { id: "c", text: "Amazon S3 Glacier", isCorrect: true },
      ],
      format: "MULTIPLE_ANSWER",
      examContext: {
        examName: "AWS Certified Solutions Architect – Associate",
        examCode: "SAA-C03",
        styleGuidelines: "Scenario based.\n\nTarget level: Grade 10.",
        objective: "Domain 1: storage",
      },
      // chunk text is sent as typed (the backend measures the raw length); id and source trimmed
      referenceChunks: [{ chunkId: "note-1", text: "  S3 stores objects.  ", source: "AWS docs" }],
    });
  });

  it("sends a preset's level as targetDifficulty and the typed exam for Other…", () => {
    expect(
      toRequest(valid(), session({ preset: "AIF-C01", level: "FOUNDATIONAL" })).examContext,
    ).toStrictEqual({
      examName: "AWS Certified AI Practitioner",
      examCode: "AIF-C01",
      targetDifficulty: "FOUNDATIONAL",
    });
    const other = session({ preset: OTHER, examName: " Grade 10 biology ", examCode: " ", level: "EXPERT" });
    expect(toRequest(valid(), other).examContext).toStrictEqual({
      examName: "Grade 10 biology",
      targetDifficulty: "EXPERT",
    });
  });

  it("merges the session with the question's objective, either alone", () => {
    expect(toRequest(valid({ objective: "Objective" }), session()).examContext).toStrictEqual({
      objective: "Objective",
    });
    expect(toRequest(valid(), session({ styleGuidelines: "Formal." })).examContext).toStrictEqual({
      styleGuidelines: "Formal.",
    });
    expect(toRequest(valid(), session({ level: OTHER, levelText: "Year 2" })).examContext).toStrictEqual({
      styleGuidelines: "Target level: Year 2.",
    });
  });

  it("maps both formats with their correct answers", () => {
    const single = toRequest(valid(), session());
    expect(single.format).toBe("SINGLE_ANSWER");
    expect(single.options.map((o) => o.isCorrect)).toEqual([true, false, false, false]);
    const d = valid({ format: "MULTIPLE_ANSWER" });
    d.options = d.options.map((o, i) => ({ ...o, isCorrect: i === 1 || i === 3 }));
    const multiple = toRequest(d, session());
    expect(multiple.format).toBe("MULTIPLE_ANSWER");
    expect(multiple.options.filter((o) => o.isCorrect).map((o) => o.id)).toEqual(["b", "d"]);
  });

  it("keeps the sample's own note ids and sources", () => {
    const r = toRequest(SAMPLES[0]!.draft, session());
    expect(r.referenceChunks?.[0]).toStrictEqual({
      chunkId: "nlp-tasks",
      text: SAMPLES[0]!.draft.chunks[0]!.text,
      source: "demo study notes",
    });
  });
});

describe("toRequest: omit, don't default", () => {
  it("leaves out every blank optional field and empty group", () => {
    const d = valid({ objective: "  \n", chunks: [] });
    d.options[0]!.explanation = "   ";
    const blankSession = session({
      preset: OTHER,
      examName: "  ",
      examCode: "",
      level: OTHER,
      levelText: " ",
      styleGuidelines: "\t",
    });
    const r = toRequest(d, blankSession);
    expect(Object.keys(r)).toEqual(["stem", "options", "format"]);
    for (const o of r.options) expect(Object.keys(o)).toEqual(["id", "text", "isCorrect"]);
    // no key holds an empty string or undefined anywhere
    expect(JSON.stringify(r)).not.toMatch(/:""/);
    expect(JSON.parse(JSON.stringify(r))).toStrictEqual(r);
  });

  it("leaves out a blank note source but keeps the note", () => {
    const r = toRequest(valid({ chunks: [{ chunkId: "note-1", text: "Text", source: "  " }] }), session());
    expect(r.referenceChunks).toStrictEqual([{ chunkId: "note-1", text: "Text" }]);
  });
});

describe("toRequest: answer ids", () => {
  it("are positional letters a…j, unique and within the backend's id rule", () => {
    const d = valid();
    while (d.options.length < LIMITS.optionsMax)
      d.options.push({ id: `x${d.options.length}`, text: "More", isCorrect: false, explanation: "" });
    const ids = toRequest(d, session()).options.map((o) => o.id);
    expect(ids).toEqual([..."abcdefghij"]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id.trim().length).toBeGreaterThanOrEqual(1);
    for (const id of ids) expect(id.length).toBeLessThanOrEqual(LIMITS.optionIdMax);
  });

  it("follow the order on screen, not the draft's internal ids (a removed row leaves no gap)", () => {
    const d = valid();
    d.options = [d.options[0]!, d.options[2]!, d.options[3]!]; // "b" removed
    expect(d.options.map((o) => o.id)).toEqual(["a", "c", "d"]);
    expect(toRequest(d, session()).options.map((o) => o.id)).toEqual(["a", "b", "c"]);
    expect(answerId(0)).toBe("a");
    expect(answerId(9)).toBe("j");
  });
});

describe("toRequest: only the request's own fields", () => {
  const SERVER_OWNED = [
    "model",
    "modelId",
    "prompt",
    "systemPrompt",
    "tools",
    "allowedTools",
    "skills",
    "maxIterations",
    "maxTokens",
    "timeoutSeconds",
    "temperature",
    "topP",
    "actorId",
    "sessionId",
    "runtimeSessionId",
    "dimensions",
    "theme",
    "voice",
  ];

  it("never sends a server-owned or theme field, even if the inputs carry one", () => {
    const polluted = { ...SAMPLES[0]!.draft, model: "x", temperature: 1, tools: ["*"] } as unknown as Draft;
    const pollutedSession = { ...session({ preset: "AIF-C01" }), theme: "mad", maxTokens: 9 } as ExamSession;
    const keys = allKeys(toRequest(polluted, pollutedSession));
    for (const k of SERVER_OWNED) expect(keys.has(k), k).toBe(false);
  });

  it("uses only properties the OpenAPI schemas declare (docs/api/openapi.yaml)", () => {
    const schema = {
      InspectionRequest: openApiProperties("InspectionRequest"),
      AnswerOption: openApiProperties("AnswerOption"),
      ExamContext: openApiProperties("ExamContext"),
      ReferenceChunk: openApiProperties("ReferenceChunk"),
    };
    // sanity: the reader found the schemas it should have
    expect(schema.InspectionRequest).toEqual(["stem", "options", "format", "examContext", "referenceChunks"]);
    expect(schema.ReferenceChunk).toEqual(["chunkId", "text", "source"]);

    const d: Draft = { ...SAMPLES[0]!.draft, objective: "Objective" };
    d.options[0] = { ...d.options[0]!, explanation: "Because." };
    const r = toRequest(
      d,
      session({ preset: "AIF-C01", level: OTHER, levelText: "Hard", styleGuidelines: "S" }),
    );
    const sub = (keys: string[], allowed: string[]) => expect(allowed).toEqual(expect.arrayContaining(keys));
    sub(Object.keys(r), schema.InspectionRequest);
    for (const o of r.options) sub(Object.keys(o), schema.AnswerOption);
    sub(Object.keys(r.examContext!), schema.ExamContext);
    for (const c of r.referenceChunks!) sub(Object.keys(c), schema.ReferenceChunk);
  });
});

/**
 * Property-style check without a new dependency (`fast-check` is not one): a seeded generator
 * builds drafts and sessions that the browser's validation accepts, and every one must map to a
 * body the backend mirror accepts. Seeded, so a failure is reproducible from the printed seed.
 */
describe("toRequest: any valid entry maps to a request the backend accepts", () => {
  function prng(seed: number) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function generator(rand: () => number) {
    const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
    const pick = <T>(xs: readonly T[]): T => xs[int(0, xs.length - 1)]!;
    const CHARS = [..."abcXYZ019 é—?.,\n\t"];
    const pad = () => pick(["", " ", "  \n", "\t"]);
    /** Non-blank after trim, trimmed length 1..max (often exactly max), with optional padding. */
    const text = (max: number) => {
      const n = rand() < 0.1 ? max : int(1, Math.min(max, 60));
      let s = "";
      while (s.length < n) s += pick(CHARS);
      s = "x" + s.slice(1, n - 1) + (n > 1 ? "y" : "");
      return pad() + s.slice(0, n) + pad();
    };
    const optional = (max: number) => (rand() < 0.4 ? pick(["", " ", "\n "]) : text(max));
    const ID_CHARS = [..."abcXYZ019._-"];
    const chunkId = (k: number) =>
      rand() < 0.5 ? `note-${k + 1}` : Array.from({ length: int(1, 64) }, () => pick(ID_CHARS)).join("");

    return (): { draft: Draft; session: ExamSession } => {
      const format = pick(["SINGLE_ANSWER", "MULTIPLE_ANSWER"] as const);
      const n = int(LIMITS.optionsMin, LIMITS.optionsMax);
      const keyCount = format === "SINGLE_ANSWER" ? 1 : int(2, Math.min(3, n));
      const keyIdx = new Set<number>();
      while (keyIdx.size < keyCount) keyIdx.add(int(0, n - 1));
      const chunkCount = rand() < 0.05 ? LIMITS.chunksMax : int(0, 4);
      const ids = new Set<string>();
      const chunks: Draft["chunks"] = [];
      for (let k = 0; chunks.length < chunkCount; k++) {
        const id = chunkId(k);
        if (ids.has(id)) continue;
        ids.add(id);
        const raw = rand() < 0.05 ? "z".repeat(LIMITS.chunkTextMax) : text(200);
        chunks.push({
          chunkId: rand() < 0.2 ? ` ${id} ` : id,
          text: raw,
          source: optional(LIMITS.chunkSourceMax),
        });
      }
      const draft: Draft = {
        stem: text(LIMITS.stemMax),
        format,
        options: Array.from({ length: n }, (_, i) => ({
          id: `k${i}`,
          text: text(LIMITS.optionTextMax),
          isCorrect: keyIdx.has(i),
          explanation: optional(LIMITS.explanationMax),
        })),
        objective: optional(LIMITS.objectiveMax),
        chunks,
      };
      const exam: ExamSession = {
        preset: pick(["", OTHER, ...EXAM_PRESETS.map((p) => p.code)] as const),
        examName: optional(LIMITS.examNameMax),
        examCode: optional(LIMITS.examCodeMax),
        level: pick(["", OTHER, ...LEVELS] as const),
        levelText: optional(100),
        styleGuidelines: optional(LIMITS.styleGuidelinesMax - 200),
      };
      return { draft, session: exam };
    };
  }

  it.each([1, 2, 3])("seed %i: 300 generated entries", (seed) => {
    const next = generator(prng(seed));
    let checked = 0;
    for (let run = 0; run < 300; run++) {
      const { draft, session: exam } = next();
      // the generator aims at valid input; the browser's validation is the precondition
      const errors = { ...validateDraft(draft, M), ...validateSession(exam, M) };
      expect(errors, `seed ${seed} run ${run}`).toEqual({});
      const r = toRequest(draft, exam);
      expect(backendRejects(r), `seed ${seed} run ${run}`).toBeNull();
      expect(JSON.parse(JSON.stringify(r)), `seed ${seed} run ${run}`).toStrictEqual(r);
      checked++;
    }
    expect(checked).toBe(300);
  });

  it("the samples map to requests the backend accepts", () => {
    for (const s of SAMPLES) expect(backendRejects(toRequest(s.draft, session())), s.id).toBeNull();
  });

  it("the mirror itself refuses what the backend refuses (blank optional, bad key count, bad note id)", () => {
    const ok = toRequest(valid(), session());
    expect(backendRejects(ok)).toBeNull();
    expect(backendRejects({ ...ok, examContext: { examName: "" } })).toBe("examName");
    expect(backendRejects({ ...ok, options: ok.options.map((o) => ({ ...o, explanation: " " })) })).toBe(
      "explanation",
    );
    expect(backendRejects({ ...ok, options: ok.options.map((o) => ({ ...o, isCorrect: true })) })).toBe(
      "single key count",
    );
    expect(backendRejects({ ...ok, referenceChunks: [{ chunkId: "bad id", text: "t" }] })).toBe(
      "chunk id bad id",
    );
  });
});
