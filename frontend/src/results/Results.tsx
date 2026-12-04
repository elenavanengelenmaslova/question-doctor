import { useCallback, useRef, useState, type KeyboardEvent } from "react";
import type { NarrationLoader } from "../api/narrate";
import { useTheme } from "../themes/ThemeContext";
import { Evidence } from "./Evidence";
import { Findings } from "./Findings";
import { Fix } from "./Fix";
import { Hero, KeyChange } from "./Hero";
import { NarrationContext } from "./narrationContext";
import { NarratorBar } from "./NarratorBar";
import { Overview } from "./Overview";
import { ResultsFooter } from "./ResultsFooter";
import type { ReportView, ResultsView } from "./resultsView";
import { useNarration } from "./useNarration";

type TabId = "overview" | "findings" | "fix" | "evidence";
const TABS: readonly TabId[] = ["overview", "findings", "fix", "evidence"];

/**
 * The results screen (task 4.3, Req 9.2), driven only by the view model (useResultsView).
 *
 * - `report`: hero, answer-key card, then the four tabs.
 * - `no-report`: a COMPLETED run without a usable report says so plainly (nothing is invented).
 * - `failed` and `pending`: nothing here; InspectionProgress shows the failure and the waiting.
 *
 * Mount with `key={inspectionId}` so a new inspection starts on Overview with everything closed.
 * `onNext` is the footer's "next question" (Req 9.4); the App clears the question and keeps the
 * exam session.
 *
 * Narration (Req 10.6): with the `narrator` flag on, a report on screen in Containment Lab or Mad
 * Scientist asks /api/narrate for that voice (useNarration) and swaps the narrated feedback texts
 * into the `Text` slots. Professional, a flag that is off or still loading, and "show original
 * wording" all show the original wording exactly. A 401 calls `onSessionExpired`.
 */
interface NarrationProps {
  /** The `/api/config` narrator flag; false while the config is loading or unreadable. */
  narrator?: boolean;
  onSessionExpired?: () => void;
  /** Tests inject the narrate call; the app uses the same-origin proxy. */
  loadNarration?: NarrationLoader;
}

export function Results({
  view,
  onNext,
  ...narration
}: { view: ResultsView | undefined; onNext?: () => void } & NarrationProps) {
  const { L } = useTheme();
  if (!view || view.kind === "failed" || view.kind === "pending") return null;
  if (view.kind === "no-report")
    return (
      <section className="panel res-noreport" role="status" data-testid="no-report" data-reason={view.reason}>
        <h2>{L.noReportTitle}</h2>
        <p>{view.reason === "absent" ? L.noReport : L.noReportMalformed}</p>
      </section>
    );
  return <ReportResults view={view} onNext={onNext} {...narration} />;
}

function ReportResults({
  view,
  onNext,
  narrator = false,
  onSessionExpired,
  loadNarration,
}: { view: ReportView; onNext?: () => void } & NarrationProps) {
  const { L, theme } = useTheme();
  const narration = useNarration({
    inspectionId: view.inspectionId,
    theme,
    enabled: narrator,
    onUnauthorized: onSessionExpired,
    load: loadNarration,
  });
  // Kept across theme switches on this results screen, like the prototypes' toggle.
  const [showOriginal, setShowOriginal] = useState(false);
  const narrated = narration.status === "ready" && !showOriginal ? narration.items : null;
  const [tab, setTab] = useState<TabId>("overview");
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});

  const toggle = useCallback(
    (dim: string) =>
      setOpen((prev) => {
        const next = new Set(prev);
        if (next.has(dim)) next.delete(dim);
        else next.add(dim);
        return next;
      }),
    [],
  );
  const openFromTile = useCallback((dim: string) => {
    setOpen((prev) => new Set(prev).add(dim));
    setTab("findings");
  }, []);

  const labels: Record<TabId, string> = {
    overview: L.tabOverview,
    findings: L.tabFindings,
    fix: L.tabFix,
    evidence: L.tabEvidence,
  };
  const counts: Partial<Record<TabId, number>> = {
    findings: view.counts.findings,
    fix: view.counts.changes,
    evidence: view.counts.evidence,
  };

  // WAI-ARIA tabs with automatic activation: arrows move and select, Home / End jump.
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = TABS.indexOf(tab);
    const target =
      e.key === "ArrowRight"
        ? TABS[(i + 1) % TABS.length]
        : e.key === "ArrowLeft"
          ? TABS[(i - 1 + TABS.length) % TABS.length]
          : e.key === "Home"
            ? TABS[0]
            : e.key === "End"
              ? TABS[TABS.length - 1]
              : undefined;
    if (!target) return;
    e.preventDefault();
    setTab(target);
    tabRefs.current[target]?.focus();
  };

  return (
    <section className="results" aria-label={L.resultsLabel} data-testid="results">
      <Hero view={view} />
      <KeyChange view={view} />
      <NarratorBar
        narration={narration}
        showOriginal={showOriginal}
        onToggle={() => setShowOriginal((v) => !v)}
      />
      <NarrationContext value={narrated}>
        <div className="res-tabs" role="tablist" aria-label={L.tabsLabel}>
          {TABS.map((t) => (
            <button
              key={t}
              ref={(el) => {
                tabRefs.current[t] = el;
              }}
              type="button"
              role="tab"
              id={`res-tab-${t}`}
              aria-selected={tab === t}
              aria-controls={`res-panel-${t}`}
              tabIndex={tab === t ? 0 : -1}
              data-testid={`tab-${t}`}
              onClick={() => setTab(t)}
              onKeyDown={onKeyDown}
            >
              {labels[t]}
              {counts[t] !== undefined && (
                <>
                  {" "}
                  <em className="res-tab-count">{counts[t]}</em>
                </>
              )}
            </button>
          ))}
        </div>
        {TABS.map((t) => (
          <div
            key={t}
            role="tabpanel"
            id={`res-panel-${t}`}
            aria-labelledby={`res-tab-${t}`}
            tabIndex={0}
            hidden={tab !== t}
            className="res-pane"
            data-testid={`panel-${t}`}
          >
            {t === "overview" && <Overview dimensions={view.dimensions} onOpen={openFromTile} />}
            {t === "findings" && <Findings dimensions={view.dimensions} open={open} onToggle={toggle} />}
            {t === "fix" && <Fix fix={view.fix} original={view.original} />}
            {t === "evidence" && <Evidence evidence={view.evidence} />}
          </div>
        ))}
      </NarrationContext>
      <ResultsFooter view={view} onNext={onNext} />
    </section>
  );
}
