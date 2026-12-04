import { describe, expect, it } from "vitest";
import {
  GATE_TEXT,
  LEXICON,
  borrowedWords,
  signatureRegex,
  uiStrings,
  withoutThemeNames,
  type ThemeId,
} from "../src/themes/lexicon";

const THEMES = Object.keys(LEXICON) as ThemeId[];

describe("theme lexicon", () => {
  it("every theme defines the same keys", () => {
    const keys = (t: ThemeId) => Object.keys(LEXICON[t]).sort();
    for (const t of THEMES) expect(keys(t)).toEqual(keys("containment"));
  });

  it.each(THEMES)("%s never uses another theme's signature words", (theme) => {
    expect(borrowedWords(theme)).toEqual([]);
  });

  it("Professional has no jargon, no narration vocabulary and no narrated-voice labels", () => {
    expect(LEXICON.pro.signature).toEqual([]);
    expect(LEXICON.pro.vocabulary).toEqual([]);
    expect(LEXICON.pro.narratedOn).toBe("");
    for (const other of ["containment", "mad"] as const) {
      const re = signatureRegex(LEXICON[other].signature)!;
      // theme names aside: the switch names all three themes
      expect(
        uiStrings(LEXICON.pro)
          .map(withoutThemeNames)
          .filter((s) => re.test(s)),
      ).toEqual([]);
    }
  });

  it("the two narrated themes do not share signature words", () => {
    const c = new Set(LEXICON.containment.signature),
      m = LEXICON.mad.signature;
    expect(m.filter((w) => c.has(w))).toEqual([]);
  });

  it("each narrated theme's own vocabulary is not another theme's signature", () => {
    for (const [theme, other] of [
      ["containment", "mad"],
      ["mad", "containment"],
    ] as const) {
      const re = signatureRegex(LEXICON[other].signature)!;
      expect(LEXICON[theme].vocabulary.filter((w) => re.test(w))).toEqual([]);
    }
  });

  it("the Gate's shared words use no theme's signature words (theme names aside)", () => {
    const names = new RegExp(THEMES.map((t) => LEXICON[t].themeName).join("|"), "gi");
    for (const t of THEMES) {
      const re = signatureRegex(LEXICON[t].signature);
      if (!re) continue;
      const texts = Object.values(GATE_TEXT).map((v) => v.replace(names, ""));
      expect(texts.filter((s) => re.test(s))).toEqual([]);
    }
  });
  it("themed verdict and badge words differ per theme", () => {
    for (const k of ["REPAIRED", "UNRESOLVED", "REVIEW_ONLY"] as const)
      expect(new Set(THEMES.map((t) => LEXICON[t].verdict[k])).size).toBe(3);
    for (const k of ["ok", "warn", "bad", "unk"] as const)
      expect(new Set(THEMES.map((t) => LEXICON[t].tone[k])).size).toBe(3);
  });
});
