import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { InspectionClient } from "../src/api/client";
import { App } from "../src/App";
import type { InspectionStatusResponse } from "../src/domain/types";
import { SAMPLES } from "../src/samples/samples";
import { fill, LEXICON, signatureRegex, withoutThemeNames, type ThemeId } from "../src/themes/lexicon";
import { fixtures, renderWith, scriptedClient, signedOutAuth } from "./helpers";

/**
 * Task 2.4 guard (Req 7.1–7.2): every word on screen comes from the active theme's lexicon, so no
 * screen shows another theme's signature words; and no component hard-codes a theme word.
 *
 * Theme names are allowed anywhere (the doors and the switch name all three themes). Backend
 * content (question, options, explanations, findings, ids) and sample questions are the caller's
 * data, never themed, so they are left out of the check.
 */
const THEMES = Object.keys(LEXICON) as ThemeId[];
const config = async () => ({ signUp: true, google: true, narrator: false });

/** Every string leaf of a value (fixtures, samples): the content that is not UI wording. */
function leaves(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => leaves(x, out));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => leaves(x, out));
  return out;
}
const CONTENT = [...leaves(fixtures), ...leaves(SAMPLES)].filter((s) => s.trim().length > 0);
const isContent = (text: string) => CONTENT.some((c) => c.includes(text));

/** The words a user sees or hears on the current screen: text nodes plus accessible attributes. */
function screenWords(): string[] {
  const words: string[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.textContent?.trim() ?? "";
    const parent = n.parentElement;
    // backend values (verdict codes, ids, reasons) are shown raw in <code> and .raw by design
    if (!text || !parent || parent.closest("code, .raw, textarea, script, style")) continue;
    if (!isContent(text)) words.push(text);
  }
  for (const el of document.body.querySelectorAll("*")) {
    for (const attr of ["aria-label", "placeholder", "title", "alt"]) {
      const v = el.getAttribute(attr)?.trim();
      if (v && !isContent(v)) words.push(v);
    }
  }
  return words;
}

/** Words on screen that belong to a theme other than `theme`. Empty means the screen is clean. */
function borrowedOnScreen(theme: ThemeId): string[] {
  const words = screenWords().map(withoutThemeNames);
  const out: string[] = [];
  for (const other of THEMES) {
    if (other === theme) continue;
    const re = signatureRegex(LEXICON[other].signature);
    if (!re) continue;
    for (const w of words) {
      const m = w.match(re);
      if (m) out.push(`${other}'s "${m[1]}" in: ${w}`);
    }
  }
  return out;
}

const running = (id: string): InspectionStatusResponse => ({ inspectionId: id, status: "RUNNING" });

describe("rendered screens use only the active theme's words (Req 7.2)", () => {
  it.each(THEMES)("%s: the Gate", async (theme) => {
    renderWith(<App loadConfig={config} />, { auth: signedOutAuth(), theme });
    await screen.findByLabelText("Email");
    await screen.findByRole("button", { name: /Google/ });
    expect(borrowedOnScreen(theme)).toEqual([]);
  });

  it.each(THEMES)("%s: the exam screen, both steps, with a sample loaded and errors shown", async (theme) => {
    const { client } = scriptedClient([fixtures.repaired]);
    const user = userEvent.setup();
    renderWith(<App client={client} />, { theme });
    await user.click(await screen.findByRole("button", { name: LEXICON[theme].next }));
    expect(screen.getByText(LEXICON[theme].errEmptyQuestion)).toBeInTheDocument();
    expect(borrowedOnScreen(theme)).toEqual([]);
    await user.selectOptions(screen.getByLabelText(LEXICON[theme].sampleLabel), "wrong-key");
    await user.click(screen.getByRole("button", { name: LEXICON[theme].next }));
    expect(screen.getByRole("button", { name: LEXICON[theme].submit })).toBeInTheDocument();
    expect(borrowedOnScreen(theme)).toEqual([]);
  });

  it.each(THEMES)(
    "%s: the skinned entry parts (stepper, answer rows, extras, notes) in both formats",
    async (theme) => {
      const L = LEXICON[theme];
      const { client } = scriptedClient([fixtures.repaired]);
      const user = userEvent.setup();
      renderWith(<App client={client} />, { theme });
      await user.selectOptions(await screen.findByLabelText(L.sampleLabel), "wrong-key");
      await user.click(screen.getByRole("radio", { name: new RegExp(L.multi) }));
      await user.click(screen.getByRole("button", { name: L.next }));
      await user.click(screen.getByRole("button", { name: L.addAnswer }));
      await user.click(screen.getByRole("button", { name: fill(L.explainToggle, { letter: "A" }) }));
      const details = screen.getByText(L.extras).closest("details")!;
      if (!details.open) await user.click(details.querySelector("summary")!);
      await user.click(await screen.findByRole("button", { name: L.addNote }));
      await user.click(screen.getByRole("button", { name: L.submit })); // errors on the new rows
      expect(screen.getByTestId("note-0")).toBeInTheDocument();
      expect(document.querySelectorAll('[data-testid="entry-steps"] li')).toHaveLength(2);
      expect(borrowedOnScreen(theme)).toEqual([]);
    },
  );

  it.each(THEMES)("%s: progress while the inspection runs", async (theme) => {
    window.history.replaceState(null, "", "/?inspection=insp-running");
    const client: InspectionClient = {
      start: async () => ({ inspectionId: "insp-running", status: "ACCEPTED" }),
      get: async () => running("insp-running"),
    };
    renderWith(<App client={client} />, { theme });
    expect(await screen.findByTestId("inspection-status")).toHaveTextContent("RUNNING");
    expect(borrowedOnScreen(theme)).toEqual([]);
  });

  it("the screen scan sees themed words (positive control: a Containment result read as Professional)", async () => {
    window.history.replaceState(null, "", `/?inspection=${fixtures.repaired.inspectionId}`);
    const { client } = scriptedClient([fixtures.repaired]);
    renderWith(<App client={client} />, { theme: "containment" });
    await screen.findByTestId("verdict-raw");
    const found = borrowedOnScreen("pro");
    expect(found.some((f) => f.includes(LEXICON.containment.verdict.REPAIRED))).toBe(true);
    expect(found.some((f) => f.includes(LEXICON.containment.tabFindings))).toBe(true);
  });

  const results = ["repaired", "unresolved", "reviewOnly", "failed"] as const;
  it.each(THEMES.flatMap((t) => results.map((r) => [t, r] as const)))(
    "%s: the %s result",
    async (theme, which) => {
      const fixture = fixtures[which];
      window.history.replaceState(null, "", `/?inspection=${fixture.inspectionId}`);
      const { client } = scriptedClient([fixture]);
      renderWith(<App client={client} />, { theme });
      await screen.findByTestId(which === "failed" ? "inspection-failed" : "verdict-raw");
      expect(borrowedOnScreen(theme)).toEqual([]);
    },
  );

  const reports = ["repaired", "unresolved", "reviewOnly"] as const;
  it.each(THEMES.flatMap((t) => reports.map((r) => [t, r] as const)))(
    "%s: each results tab of the %s result, with every finding opened",
    async (theme, which) => {
      const L = LEXICON[theme];
      const fixture = fixtures[which];
      window.history.replaceState(null, "", `/?inspection=${fixture.inspectionId}`);
      const { client } = scriptedClient([fixture]);
      const user = userEvent.setup();
      renderWith(<App client={client} />, { theme });
      await screen.findByTestId("results");
      for (const tab of ["overview", "findings", "fix", "evidence"]) {
        await user.click(screen.getByTestId(`tab-${tab}`));
        if (tab === "findings")
          for (const b of screen.getAllByRole("button", { name: new RegExp(`^${L.readMore}`) }))
            await user.click(b);
        const panel = screen.getByTestId(`panel-${tab}`);
        expect(panel.hidden).toBe(false);
        expect(panel.textContent?.trim()).not.toBe("");
        expect(borrowedOnScreen(theme)).toEqual([]);
      }
    },
  );
});

/**
 * Static guard: no theme's signature word in a string literal or JSX text of the app's own
 * components. Words come from `L`; the lexicon itself and the sample questions (user content) are
 * the only places that may hold them. Comments are ignored.
 */
const SRC = resolve(__dirname, "../src");
const SKIP = new Set(["themes/lexicon.ts", "samples/samples.ts"]);
/** Technical words that start like a signature word ("lab" → label) and are never shown. */
const TECHNICAL = /\blabel(?:s|led|ledby)?\b/gi;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !SKIP.has(relative(SRC, path)) ? [path] : [];
  });
}

function literals(source: string): string[] {
  const code = source
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "") // JSX comments
    .replace(/\/\*[\s\S]*?\*\//g, "") // block comments
    .replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1"); // line comments (not URLs)
  const strings = code.match(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g) ?? [];
  const jsxText = [...code.matchAll(/>([^<>{}]*[A-Za-z][^<>{}]*)</g)].map((m) => m[1]!);
  // A lowercase token without spaces is an id, not a word on screen: theme ids ("containment"),
  // CSS classes ("scare-breach"), file paths, phase names. Rendered words are checked above.
  const token = /^["'`][a-z0-9_./:#-]*["'`]$/;
  return [...strings.filter((s) => !token.test(s)), ...jsxText];
}

describe("components hard-code no theme words (Req 7.1)", () => {
  const files = sourceFiles(SRC);
  const all = THEMES.flatMap((t) => LEXICON[t].signature);
  const re = signatureRegex(all)!;

  it("scans the app's source files", () => {
    expect(files.map((f) => relative(SRC, f))).toEqual(
      expect.arrayContaining([
        "App.tsx",
        "shell/TopBar.tsx",
        "gate/Gate.tsx",
        "entry/EntryForm.tsx",
        "entry/Stepper.tsx",
        "entry/AnswerRow.tsx",
        "entry/Extras.tsx",
        "entry/FieldError.tsx",
        "entry/skins.ts",
        "results/Results.tsx",
        "results/Hero.tsx",
        "results/Overview.tsx",
        "results/Findings.tsx",
        "results/Fix.tsx",
        "results/Evidence.tsx",
        "results/parts.tsx",
        "results/ResultsFooter.tsx",
        "results/copyText.ts",
      ]),
    );
  });

  it.each(sourceFiles(SRC).map((f) => [relative(SRC, f), f]))("%s", (_name, file) => {
    const found = literals(readFileSync(file, "utf8"))
      .map((s) => withoutThemeNames(s).replace(TECHNICAL, ""))
      .filter((s) => re.test(s));
    expect(found).toEqual([]);
  });

  it("the guard itself catches a hard-coded theme word", () => {
    const sample = `export const X = () => <h2>Containment report</h2>; const y = "Lab notebook";`;
    const found = literals(sample)
      .map((s) => withoutThemeNames(s).replace(TECHNICAL, ""))
      .filter((s) => re.test(s));
    expect(found).toEqual(['"Lab notebook"', "Containment report"]);
  });
});
