import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  choosePreset,
  EXAM_PRESETS,
  emptySession,
  examOf,
  OTHER,
  sentStyleGuidelines,
  sessionContext,
  sessionLabel,
  validateSession,
  type ExamSession,
} from "../src/entry/examSession";
import { SESSION_STORAGE_KEY, SESSION_VERSION, sessionStore } from "../src/entry/sessionStore";
import { fill, LEXICON } from "../src/themes/lexicon";

/** Task 3.2 (Req 8.3): the exam session's presets, "Other…" choices, limits and storage. */
const M = LEXICON.containment;
const s = (patch: Partial<ExamSession> = {}): ExamSession => ({ ...emptySession(), ...patch });
const x = (n: number) => "x".repeat(n);

describe("presets (the approved prototypes' list)", () => {
  it("are exactly the prototypes' PRESETS, with the same name, code and level", () => {
    // Every prototype declares the same table; the app must not add, drop or change an exam.
    for (const file of ["containment-flow.html", "mad-scientist-flow.html", "pro-mockup.html"]) {
      const html = readFileSync(resolve(__dirname, "../../docs/kiroween/prototype", file), "utf8");
      const table = html.match(/const PRESETS = \{([\s\S]*?)\};/)![1]!;
      const rows = [...table.matchAll(/"([A-Z0-9-]+)": \["([^"]+)", "([A-Z]+)"\]/g)].map((m) => ({
        code: m[1],
        name: m[2],
        level: m[3],
      }));
      expect(rows, file).toEqual(EXAM_PRESETS.map((p) => ({ ...p })));
    }
  });

  it("picking a preset fills name, code and level; the level stays editable", () => {
    const picked = choosePreset(s({ level: "EXPERT" }), "SAA-C03");
    expect(picked.level).toBe("ASSOCIATE");
    expect(examOf(picked)).toEqual({
      name: "AWS Certified Solutions Architect – Associate",
      code: "SAA-C03",
    });
    expect(sessionContext({ ...picked, level: "EXPERT" })).toEqual({
      examName: "AWS Certified Solutions Architect – Associate",
      examCode: "SAA-C03",
      targetDifficulty: "EXPERT",
    });
  });

  it("'Other…' uses the typed name and code and keeps the level; 'none' sends no exam", () => {
    const other = choosePreset(s({ level: "EXPERT", examName: " Grade 10 biology ", examCode: "" }), OTHER);
    expect(other.level).toBe("EXPERT");
    expect(sessionContext(other)).toEqual({ examName: "Grade 10 biology", targetDifficulty: "EXPERT" });
    // typed values are kept but not sent while a preset or "none" is chosen
    expect(sessionContext(choosePreset(other, ""))).toEqual({ targetDifficulty: "EXPERT" });
    expect(examOf(choosePreset(other, "AIF-C01")).code).toBe("AIF-C01");
  });

  it("the chip names the exam, or says none is set", () => {
    expect(sessionLabel(choosePreset(s(), "AIF-C01"), M.sessionNone)).toBe(
      "AWS Certified AI Practitioner · AIF-C01",
    );
    expect(sessionLabel(s({ preset: OTHER, examCode: "BIO-101" }), M.sessionNone)).toBe("BIO-101");
    expect(sessionLabel(s(), M.sessionNone)).toBe(M.sessionNone);
  });
});

describe("level 'Other…' (sent inside the style guidelines)", () => {
  it("never sends a targetDifficulty the API does not accept", () => {
    const ctx = sessionContext(s({ level: OTHER, levelText: "Grade 10" }));
    expect(ctx).not.toHaveProperty("targetDifficulty");
    expect(ctx.styleGuidelines).toBe("Target level: Grade 10.");
  });

  it("is appended after the typed guidelines, one sentence, trimmed", () => {
    expect(
      sentStyleGuidelines(
        s({ styleGuidelines: " Scenario-based. ", level: OTHER, levelText: " first year. " }),
      ),
    ).toBe("Scenario-based.\n\nTarget level: first year.");
  });

  it("a blank custom level, or the text of a level no longer 'Other…', is not sent", () => {
    expect(sessionContext(s({ level: OTHER, levelText: "  " }))).toEqual({});
    expect(sessionContext(s({ level: "EXPERT", levelText: "Grade 10" }))).toEqual({
      targetDifficulty: "EXPERT",
    });
  });
});

describe("limits (domain/limits.ts, RRV:57-60)", () => {
  it.each([
    ["examName", 200],
    ["examCode", 50],
  ] as const)("Other… %s: at most %d characters after trimming", (field, max) => {
    expect(validateSession(s({ preset: OTHER, [field]: ` ${x(max)} ` }), M)).toEqual({});
    expect(validateSession(s({ preset: OTHER, [field]: x(max + 1) }), M)).toEqual({
      [`session.${field}`]: fill(M.errTooLong, { max }),
    });
    // not checked (not sent) while a preset is chosen
    expect(validateSession(s({ preset: "AIF-C01", [field]: x(max + 1) }), M)).toEqual({});
  });

  it("style guidelines: at most 10000, and the custom level counts towards them", () => {
    expect(validateSession(s({ styleGuidelines: ` ${x(10000)} ` }), M)).toEqual({});
    expect(validateSession(s({ styleGuidelines: x(10001) }), M)).toEqual({
      "session.styleGuidelines": fill(M.errTooLong, { max: 10000 }),
    });
    const full = s({ styleGuidelines: x(9990), level: OTHER, levelText: "Grade 10 and above" });
    expect(sentStyleGuidelines(full).length).toBeGreaterThan(10000);
    expect(validateSession(full, M)).toEqual({
      "session.levelText": fill(M.errLevelTooLong, { max: 10000 }),
    });
  });
});

describe("session store (qd.examSession)", () => {
  const set = choosePreset(s(), "CLF-C02");

  it("gives the session back only to the user who set it; empty or cleared leaves nothing", () => {
    sessionStore.save("user-a", set);
    expect(JSON.parse(window.localStorage.getItem(SESSION_STORAGE_KEY)!)).toEqual({
      v: SESSION_VERSION,
      owner: "user-a",
      session: set,
    });
    expect(sessionStore.read("user-a")).toEqual(set);
    expect(sessionStore.read("user-b")).toBeNull();
    sessionStore.save("user-a", emptySession());
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    sessionStore.save("user-a", set);
    sessionStore.clear();
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it.each([
    ["not JSON", "{oops"],
    [
      "the prototypes' unversioned shape",
      JSON.stringify({ preset: "AIF-C01", name: "", code: "", level: "" }),
    ],
    ["another version", JSON.stringify({ v: SESSION_VERSION + 1, owner: "user-a", session: set })],
    [
      "an unknown preset",
      JSON.stringify({ v: SESSION_VERSION, owner: "user-a", session: { ...set, preset: "XYZ-01" } }),
    ],
    [
      "a level the API lacks",
      JSON.stringify({ v: SESSION_VERSION, owner: "user-a", session: { ...set, level: "HARD" } }),
    ],
  ])("drops and removes %s", (_why, raw) => {
    window.localStorage.setItem(SESSION_STORAGE_KEY, raw);
    expect(sessionStore.read("user-a")).toBeNull();
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });
});
