import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { SAMPLES } from "../src/samples/samples";
import { LEXICON, type ThemeId } from "../src/themes/lexicon";

/**
 * The browser version of the screen scan in tests/noThemeLiterals.test.tsx (Req 7.2), with the
 * same rules: signature words match at a word start, case-insensitive; every theme's name is
 * allowed anywhere; backend content (the stored reports the mock upstream serves) and the sample
 * questions are the caller's data and are left out; text inside <code>, .raw, textarea, script and
 * style is left out (backend values are shown raw there by design). Text nodes and the accessible
 * attributes (aria-label, placeholder, title, alt) are scanned, hidden ones included.
 */
const FIXTURES = ["repaired", "unresolved", "review-only", "failed"].map((name) =>
  JSON.parse(readFileSync(new URL(`../tests/fixtures/${name}.json`, import.meta.url), "utf8")),
);

function leaves(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => leaves(x, out));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => leaves(x, out));
  return out;
}

const CONTENT = [...leaves(FIXTURES), ...leaves(SAMPLES)].filter((s) => s.trim().length > 0);
const THEME_NAMES = Object.values(LEXICON).map((l) => l.themeName);

/**
 * Words on the current screen that belong to a theme other than `theme`, as
 * `<other>'s "<word>" in: <text>`. Empty means the screen is clean.
 */
export function borrowedOnScreen(page: Page, theme: ThemeId): Promise<string[]> {
  const others = (Object.keys(LEXICON) as ThemeId[])
    .filter((t) => t !== theme)
    .map((t) => ({ theme: t, words: LEXICON[t].signature }))
    .filter((o) => o.words.length > 0);
  return page.evaluate(
    ({ others, content, names }) => {
      const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const isContent = (text: string) => content.some((c) => c.includes(text));
      const withoutNames = (text: string) => text.replace(new RegExp(names.map(esc).join("|"), "gi"), "");
      const words: string[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const text = n.textContent?.trim() ?? "";
        const parent = n.parentElement;
        if (!text || !parent || parent.closest("code, .raw, textarea, script, style")) continue;
        if (!isContent(text)) words.push(text);
      }
      for (const el of document.body.querySelectorAll("*")) {
        for (const attr of ["aria-label", "placeholder", "title", "alt"]) {
          const v = el.getAttribute(attr)?.trim();
          if (v && !isContent(v)) words.push(v);
        }
      }
      const out: string[] = [];
      for (const other of others) {
        const re = new RegExp(`\\b(${other.words.map(esc).join("|")})`, "i");
        for (const w of words.map(withoutNames)) {
          const m = w.match(re);
          if (m) out.push(`${other.theme}'s "${m[1]}" in: ${w}`);
        }
      }
      return out;
    },
    { others, content: CONTENT, names: THEME_NAMES },
  );
}
