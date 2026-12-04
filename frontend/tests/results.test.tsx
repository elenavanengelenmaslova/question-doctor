import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { InspectionStatusResponse } from "../src/domain/types";
import { Results } from "../src/results/Results";
import { toResultsView, type ResultsView } from "../src/results/resultsView";
import { ThemeProvider, useTheme } from "../src/themes/ThemeContext";
import { LEXICON, type ThemeId } from "../src/themes/lexicon";
import { fixtures } from "./helpers";
import liveRepaired from "./fixtures/live-repaired.json";

/*
 * The results screen (task 4.3, Req 9.2) in all three themes. Fixtures: repaired.json,
 * unresolved.json, review-only.json and live-repaired.json are real stored GET /v1/inspections
 * responses. The `oddities` report below is hand-made (InspectionReport.kt shape) to reach the
 * branches the real runs do not: a confidence the basis cannot back, and unknown enum values.
 */
const THEMES = Object.keys(LEXICON) as ThemeId[];
const live = liveRepaired as unknown as InspectionStatusResponse;

const oddities = {
  inspectionId: "hand-made-oddities-0000000000000000",
  status: "COMPLETED",
  report: {
    verdict: "REVIEW_ONLY",
    original: {
      stem: "Which option is right?",
      options: [
        { id: "a", text: "First", isCorrect: true },
        { id: "b", text: "Second", isCorrect: false },
      ],
      format: "MULTIPLE_CHOICE",
    },
    review: {
      assessments: [
        {
          dimension: "FACTUAL_CORRECTNESS",
          verdict: "INSUFFICIENT_BASIS",
          explanation: "Not enough to go on. More detail would be needed.",
          confidence: 0.9,
          evidenceBasis: "INSUFFICIENT_BASIS",
        },
        {
          dimension: "VIBES_CHECK",
          verdict: "WOBBLY",
          explanation: "Something new the backend sent.",
          evidenceBasis: "GUT_FEELING",
        },
      ],
    },
  },
} as unknown as InspectionStatusResponse;

/** Buttons that switch the theme in place (no scare), as the top bar does after its clip. */
function Switcher() {
  const { setTheme } = useTheme();
  return (
    <>
      {THEMES.map((t) => (
        <button key={t} type="button" data-testid={`switch-${t}`} onClick={() => setTheme(t)} />
      ))}
    </>
  );
}

function renderResults(response: InspectionStatusResponse, theme: ThemeId) {
  const view: ResultsView = toResultsView(response);
  const utils = render(
    <ThemeProvider initial={theme}>
      <Switcher />
      <Results view={view} />
    </ThemeProvider>,
  );
  return { ...utils, view };
}

const tab = (id: string) => screen.getByTestId(`tab-${id}`);
const accordion = (container: HTMLElement, dim: string) =>
  container.querySelector<HTMLElement>(`.res-acc[data-dimension="${dim}"]`)!;
const readMoreOf = (acc: HTMLElement) => acc.querySelector<HTMLButtonElement>(".res-readmore")!;

describe.each(THEMES)("results screen, %s theme", (theme) => {
  const L = LEXICON[theme];

  it("tabs: arrows, Home / End, aria-selected and roving tabindex; inactive panels hidden", async () => {
    renderResults(fixtures.repaired, theme);
    const user = userEvent.setup();
    const ids = ["overview", "findings", "fix", "evidence"];
    const expectSelected = (sel: string) => {
      for (const id of ids) {
        expect(tab(id)).toHaveAttribute("aria-selected", String(id === sel));
        expect(tab(id)).toHaveAttribute("tabindex", id === sel ? "0" : "-1");
        expect(screen.getByTestId(`panel-${id}`).hidden).toBe(id !== sel);
      }
      expect(tab(sel)).toHaveFocus();
    };
    expect(screen.getByRole("tablist", { name: L.tabsLabel })).toBeInTheDocument();
    tab("overview").focus();
    await user.keyboard("{ArrowRight}");
    expectSelected("findings");
    await user.keyboard("{End}");
    expectSelected("evidence");
    await user.keyboard("{ArrowRight}");
    expectSelected("overview");
    await user.keyboard("{ArrowLeft}");
    expectSelected("evidence");
    await user.keyboard("{Home}");
    expectSelected("overview");
    expect(tab("findings")).toHaveTextContent(L.tabFindings);
    expect(screen.getByTestId("panel-findings")).toHaveAttribute("aria-labelledby", "res-tab-findings");
  });

  it("a tile opens its finding in Findings; flasks are decorative", async () => {
    const { container } = renderResults(fixtures.repaired, theme);
    const user = userEvent.setup();
    const dim = "DIFFICULTY_APPROPRIATENESS";
    const tile = container.querySelector<HTMLButtonElement>(`.res-tile[data-dimension="${dim}"]`)!;
    expect(tile).toHaveAttribute("data-tone", "warn");
    expect(tile.querySelector(".res-flask")).toHaveAttribute("aria-hidden", "true");
    expect(tile).toHaveAccessibleName(new RegExp(L.dimension[dim]));
    await user.click(tile);
    expect(tab("findings")).toHaveAttribute("aria-selected", "true");
    const acc = accordion(container, dim);
    expect(acc).toHaveAttribute("data-open", "true");
    expect(readMoreOf(acc)).toHaveAttribute("aria-expanded", "true");
    // the others stay closed
    expect(accordion(container, "FACTUAL_CORRECTNESS")).toHaveAttribute("data-open", "false");
  });

  it("read more: aria-expanded and aria-controls toggle the details", async () => {
    const { container } = renderResults(fixtures.repaired, theme);
    const user = userEvent.setup();
    await user.click(tab("findings"));
    const acc = accordion(container, "FACTUAL_CORRECTNESS");
    const button = readMoreOf(acc);
    const body = document.getElementById(button.getAttribute("aria-controls")!)!;
    expect(acc.contains(body)).toBe(true);
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveTextContent(L.readMore);
    expect(body.hidden).toBe(true);
    await user.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button).toHaveTextContent(L.showLess);
    expect(body.hidden).toBe(false);
    await user.click(button);
    expect(body.hidden).toBe(true);
  });

  it("model-knowledge assessments carry the model-judgment tag", () => {
    const { container } = renderResults(fixtures.repaired, theme);
    const basis = within(accordion(container, "FACTUAL_CORRECTNESS")).getByTestId("basis");
    expect(within(basis).getByTestId("model-judgment")).toHaveTextContent(L.modelJudgment);
    const supplied = within(accordion(container, "EXAM_STYLE_ALIGNMENT")).getByTestId("basis");
    expect(within(supplied).queryByTestId("model-judgment")).toBeNull();
  });

  it("a high confidence on an insufficient basis is withheld, never shown", () => {
    const { container } = renderResults(oddities, theme);
    const basis = within(accordion(container, "FACTUAL_CORRECTNESS")).getByTestId("basis");
    expect(within(basis).getByTestId("confidence-withheld")).toHaveTextContent(L.confidenceWithheld);
    expect(basis.textContent).not.toMatch(/90/);
  });

  it("unknown enum values are shown raw with no themed tone (dashed flask)", () => {
    const { container } = renderResults(oddities, theme);
    const tile = container.querySelector<HTMLElement>('.res-tile[data-dimension="VIBES_CHECK"]')!;
    expect(tile).toHaveAttribute("data-tone", "unknown");
    expect(tile.querySelector(".res-flask")).toHaveAttribute("aria-hidden", "true");
    expect(tile).toHaveTextContent("VIBES_CHECK");
    const badge = tile.querySelector<HTMLElement>(".badge")!;
    expect(badge).toHaveAttribute("data-tone", "unknown");
    expect(badge).toHaveTextContent(L.unknownValue);
    expect(badge.querySelector(".raw")).toHaveTextContent("WOBBLY");
    for (const word of Object.values(L.tone)) expect(badge.textContent).not.toContain(word);
    expect(within(tile).getByTestId("basis")).toHaveTextContent("GUT_FEELING");
  });

  it("the key card is hidden when the key is unchanged and shown when it changes", () => {
    const { unmount } = renderResults(fixtures.repaired, theme);
    expect(screen.queryByTestId("key-change")).toBeNull();
    expect(screen.getByTestId("fact-key")).toHaveTextContent("B → B");
    unmount();
    renderResults(live, theme);
    const card = screen.getByTestId("key-change");
    expect(card).toHaveTextContent(L.originalKey);
    expect(card).toHaveTextContent(L.correctedKey);
    expect(card.querySelector(".res-key-from b")).toHaveTextContent("C");
    expect(card.querySelector(".res-key-to b")).toHaveTextContent("A");
  });

  it("Fix keeps the original unchanged and next to the complete proposal", async () => {
    const before = structuredClone(fixtures.unresolved.report!.original);
    const { view } = renderResults(fixtures.unresolved, theme);
    const user = userEvent.setup();
    await user.click(tab("fix"));
    if (view.kind !== "report") throw new Error("expected a report");
    expect(view.original).toBe(fixtures.unresolved.report!.original);
    expect(fixtures.unresolved.report!.original).toEqual(before);
    const orig = screen.getByTestId("original-question");
    expect(orig).toHaveTextContent(L.originalTitle);
    expect(orig).toHaveTextContent(before.stem);
    const rows = orig.querySelectorAll("li[data-option]");
    expect([...rows].map((r) => r.getAttribute("data-option"))).toEqual(before.options.map((o) => o.id));
    before.options.forEach((o, i) => expect(rows[i]).toHaveTextContent(o.text));
    expect(screen.getByTestId("proposed-question")).toHaveTextContent(L.correctedTitle);
    expect(screen.getByTestId("change-list")).toBeInTheDocument();
  });

  it("fix headline names the most important change", () => {
    const { unmount } = renderResults(live, theme);
    expect(screen.getByTestId("fix-headline")).toHaveTextContent(L.mainChange);
    expect(screen.getByTestId("fix-headline").querySelector("code")).toHaveTextContent("option:a:isCorrect");
    unmount();
    renderResults(fixtures.repaired, theme);
    expect(screen.getByTestId("fix-headline").querySelector("code")).toHaveTextContent("stem");
  });

  it("REVIEW_ONLY has no proposal; Fix says so", () => {
    renderResults(fixtures.reviewOnly, theme);
    expect(screen.getByTestId("no-proposal")).toHaveTextContent(L.noFix);
    expect(screen.queryByTestId("fix-headline")).toBeNull();
  });

  // Req 5.3: the runner's kill-switch finding shows the plain "feature unavailable" note in the
  // hero; the backend's verdict stays as given. A normal report shows no such note.
  it("a kill-switch report shows the feature-unavailable note; the verdict stays as given", () => {
    const killSwitch = {
      inspectionId: "hand-made-kill-switch-00000000000000",
      status: "COMPLETED",
      report: {
        verdict: "UNRESOLVED",
        original: (oddities.report as unknown as { original: unknown }).original,
        unresolvedFindings: [
          {
            finding: "FEATURE_UNAVAILABLE: AI review is disabled; no inspection was performed.",
            resolved: false,
            reason: "The AI_REVIEW_ENABLED kill switch is off.",
          },
        ],
      },
    } as unknown as InspectionStatusResponse;
    const { unmount } = renderResults(killSwitch, theme);
    expect(screen.getByTestId("feature-unavailable")).toHaveTextContent(L.featureUnavailable);
    expect(screen.getByTestId("verdict-raw")).toHaveTextContent("UNRESOLVED");
    unmount();
    renderResults(fixtures.repaired, theme);
    expect(screen.queryByTestId("feature-unavailable")).not.toBeInTheDocument();
  });

  it("Evidence: empty states, and citations exactly as the report gives them", () => {
    const { unmount } = renderResults(fixtures.repaired, theme);
    expect(screen.getByTestId("citations-none")).toHaveTextContent(L.none);
    expect(screen.queryByTestId("security-findings")).toBeNull();
    unmount();
    renderResults(fixtures.unresolved, theme);
    const given = fixtures.unresolved.report!.proposal!.citations!;
    const items = screen.getByTestId("citations").querySelectorAll("li");
    expect(items).toHaveLength(given.length);
    given.forEach((c, i) => {
      expect(items[i]!.querySelector("code")).toHaveTextContent(c.chunkId);
      expect(items[i]).toHaveTextContent(c.supports);
    });
    expect(screen.getByTestId("fact-cited")).toHaveTextContent(String(given.length));
  });

  it("unresolved findings on a REPAIRED report are shown as recorded; the verdict stays", () => {
    renderResults(fixtures.repaired, theme);
    expect(screen.getByTestId("verdict-raw")).toHaveTextContent("REPAIRED");
    expect(screen.getByTestId("verdict")).toHaveTextContent(L.verdict.REPAIRED);
    const list = screen.getByTestId("unresolved-findings");
    const recorded = fixtures.repaired.report!.unresolvedFindings!;
    expect(list.querySelectorAll("li")).toHaveLength(recorded.length);
    expect(list).toHaveTextContent(recorded[0]!.finding);
    expect(list).toHaveTextContent(L.findingOpen);
    expect(list).toHaveTextContent(recorded[0]!.reason);
  });

  it("no-report: a COMPLETED run without a usable report says so, with no tabs", () => {
    const absent = { inspectionId: "x".repeat(32), status: "COMPLETED" } as InspectionStatusResponse;
    const { unmount } = renderResults(absent, theme);
    const box = screen.getByTestId("no-report");
    expect(box).toHaveAttribute("role", "status");
    expect(box).toHaveAttribute("data-reason", "absent");
    expect(box).toHaveTextContent(L.noReportTitle);
    expect(box).toHaveTextContent(L.noReport);
    expect(screen.queryByRole("tablist")).toBeNull();
    unmount();
    renderResults({ ...absent, report: { verdict: "REPAIRED" } } as InspectionStatusResponse, theme);
    expect(screen.getByTestId("no-report")).toHaveAttribute("data-reason", "malformed");
    expect(screen.getByTestId("no-report")).toHaveTextContent(L.noReportMalformed);
    expect(screen.queryByTestId("verdict")).toBeNull();
  });

  it("a theme switch keeps the selected tab and the open findings", async () => {
    const { container } = renderResults(fixtures.repaired, theme);
    const user = userEvent.setup();
    await user.click(tab("findings"));
    await user.click(readMoreOf(accordion(container, "CLARITY_AND_AMBIGUITY")));
    for (const other of [...THEMES.filter((t) => t !== theme), theme]) {
      act(() => fireEvent.click(screen.getByTestId(`switch-${other}`)));
      expect(document.documentElement.dataset.theme).toBe(other);
      expect(tab("findings")).toHaveAttribute("aria-selected", "true");
      expect(tab("findings")).toHaveTextContent(LEXICON[other].tabFindings);
      expect(accordion(container, "CLARITY_AND_AMBIGUITY")).toHaveAttribute("data-open", "true");
      expect(accordion(container, "FACTUAL_CORRECTNESS")).toHaveAttribute("data-open", "false");
    }
  });
});
