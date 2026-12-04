import { LIMITS } from "../domain/limits";
import type { DifficultyLevel, ExamContext } from "../domain/types";
import type { FieldErrors } from "../domain/validation";
import { fill, type Lexicon } from "../themes/lexicon";

/**
 * The exam session (Req 8.3): set once in the side panel (phone: bottom sheet), used for every
 * question until changed, kept in this browser (`qd.examSession`, sessionStore.ts). The question
 * itself (and its learning objective and reference notes) lives in the draft; the session is what
 * survives a sent question (Req 9.4).
 *
 * The preset list is the one the approved prototypes show (docs/kiroween/prototype/
 * containment-flow.html, mad-scientist-flow.html, pro-mockup.html: `PRESETS`), with the same name,
 * code and level. A preset only fills those three fields; nothing else about an exam is claimed.
 */
export const EXAM_PRESETS = [
  { code: "AIF-C01", name: "AWS Certified AI Practitioner", level: "FOUNDATIONAL" },
  { code: "CLF-C02", name: "AWS Certified Cloud Practitioner", level: "FOUNDATIONAL" },
  { code: "SAA-C03", name: "AWS Certified Solutions Architect – Associate", level: "ASSOCIATE" },
  { code: "DVA-C02", name: "AWS Certified Developer – Associate", level: "ASSOCIATE" },
  { code: "MLA-C01", name: "AWS Certified Machine Learning Engineer – Associate", level: "ASSOCIATE" },
  { code: "SAP-C02", name: "AWS Certified Solutions Architect – Professional", level: "PROFESSIONAL" },
] as const satisfies readonly { code: string; name: string; level: DifficultyLevel }[];

export type PresetCode = (typeof EXAM_PRESETS)[number]["code"];
/** The value of the "Other…" choice in both dropdowns. */
export const OTHER = "other";
export const LEVELS: readonly DifficultyLevel[] = ["FOUNDATIONAL", "ASSOCIATE", "PROFESSIONAL", "EXPERT"];

export interface ExamSession {
  /** "" = no exam (general checks only), a preset code, or "other" (typed name and code). */
  preset: PresetCode | typeof OTHER | "";
  /** Typed name and code; used only while `preset` is "other" (kept when switching away and back). */
  examName: string;
  examCode: string;
  /** "" = not set, one of the API's levels, or "other" (typed level text). */
  level: DifficultyLevel | typeof OTHER | "";
  /** The typed level; used only while `level` is "other". */
  levelText: string;
  styleGuidelines: string;
}

export function emptySession(): ExamSession {
  return { preset: "", examName: "", examCode: "", level: "", levelText: "", styleGuidelines: "" };
}

export function presetOf(code: string) {
  return EXAM_PRESETS.find((p) => p.code === code);
}

/** Picking a preset fills the level too (it can still be changed); other choices keep the level. */
export function choosePreset(s: ExamSession, preset: ExamSession["preset"]): ExamSession {
  const p = presetOf(preset);
  return { ...s, preset, ...(p ? { level: p.level } : {}) };
}

/** The exam the session names: a preset's name and code, the typed ones for "Other…", or none. */
export function examOf(s: ExamSession): { name: string; code: string } {
  const p = presetOf(s.preset);
  if (p) return { name: p.name, code: p.code };
  if (s.preset === OTHER) return { name: s.examName.trim(), code: s.examCode.trim() };
  return { name: "", code: "" };
}

/** The chip's text: "name · code", or the theme's "no exam set". */
export function sessionLabel(s: ExamSession, none: string): string {
  const { name, code } = examOf(s);
  return name || code ? [name, code].filter(Boolean).join(" · ") : none;
}

/**
 * A typed level ("Other…") goes inside `styleGuidelines`, because `targetDifficulty` accepts only
 * FOUNDATIONAL / ASSOCIATE / PROFESSIONAL / EXPERT (Kotlin `DifficultyLevel`; frontend-design.md;
 * design "Request mapping": `Target level: <text>.` appended to the style guidelines).
 */
export function levelSentence(levelText: string): string {
  const t = levelText.trim().replace(/\.+$/, "");
  return t ? `Target level: ${t}.` : "";
}

/** The style guidelines as sent: the typed guidelines, then the custom level sentence if any. */
export function sentStyleGuidelines(s: ExamSession): string {
  const parts = [s.styleGuidelines.trim(), s.level === OTHER ? levelSentence(s.levelText) : ""];
  return parts.filter(Boolean).join("\n\n");
}

/** The session's part of `examContext`. Empty values are omitted, never sent blank. */
export type SessionContext = Pick<
  ExamContext,
  "examName" | "examCode" | "targetDifficulty" | "styleGuidelines"
>;

export function sessionContext(s: ExamSession): SessionContext {
  const { name, code } = examOf(s);
  const style = sentStyleGuidelines(s);
  const out: SessionContext = {};
  if (name) out.examName = name;
  if (code) out.examCode = code;
  if (s.level && s.level !== OTHER) out.targetDifficulty = s.level;
  if (style) out.styleGuidelines = style;
  return out;
}

export type SessionMessages = Pick<Lexicon, "errTooLong" | "errLevelTooLong">;

/**
 * The API's limits on what the session sends (domain/limits.ts, RRV:57-60), measured trimmed.
 * Paths are `session.<field>`. The custom level has no limit of its own: it counts towards the
 * style guidelines, so when the guidelines alone fit but the two together do not, the level text
 * carries the error. A blank "Other…" level is simply not sent (no error).
 */
export function validateSession(s: ExamSession, m: SessionMessages): FieldErrors {
  const e: FieldErrors = {};
  const max = (template: string, n: number) => fill(template, { max: n });
  if (s.preset === OTHER) {
    if (s.examName.trim().length > LIMITS.examNameMax) {
      e["session.examName"] = max(m.errTooLong, LIMITS.examNameMax);
    }
    if (s.examCode.trim().length > LIMITS.examCodeMax) {
      e["session.examCode"] = max(m.errTooLong, LIMITS.examCodeMax);
    }
  }
  if (s.styleGuidelines.trim().length > LIMITS.styleGuidelinesMax) {
    e["session.styleGuidelines"] = max(m.errTooLong, LIMITS.styleGuidelinesMax);
  } else if (sentStyleGuidelines(s).length > LIMITS.styleGuidelinesMax) {
    e["session.levelText"] = max(m.errLevelTooLong, LIMITS.styleGuidelinesMax);
  }
  return e;
}

/** A loose shape check for a stored session: anything else is dropped, not trusted. */
export function isExamSession(v: unknown): v is ExamSession {
  if (!v || typeof v !== "object") return false;
  const s = v as Record<string, unknown>;
  return (
    ["preset", "examName", "examCode", "level", "levelText", "styleGuidelines"].every(
      (k) => typeof s[k] === "string",
    ) &&
    (s.preset === "" || s.preset === OTHER || !!presetOf(s.preset as string)) &&
    (s.level === "" || s.level === OTHER || LEVELS.includes(s.level as DifficultyLevel))
  );
}
