import { useCallback, useEffect, useRef, useState } from "react";
import { useTheme } from "../themes/ThemeContext";
import { correctedQuestionText } from "./copyText";
import type { ReportView } from "./resultsView";

/** How long "Copied" stays on the button and in the live region. */
export const COPY_RESET_MS = 3000;

type CopyState = "idle" | "copied" | "manual";

/**
 * The results footer (Req 9.4, prototypes' `.resfoot`): "Copy corrected question" when the report
 * carries a proposal, and the "next question" button.
 *
 * - The copy is the complete proposed question only (copyText.ts), never the original.
 * - A proposal whose verdict is not REPAIRED (UNRESOLVED, or a value this app does not know) is
 *   still copyable, but the button is described by a visible "not proven" note.
 * - The Clipboard API may be missing (insecure origin) or refuse (permission): then the text is shown
 *   in a read-only field, selected, with a note to copy it by hand. Nothing is lost silently.
 * - The outcome is read out by a polite live region; "Copied" resets after COPY_RESET_MS.
 */
export function ResultsFooter({ view, onNext }: { view: ReportView; onNext?: () => void }) {
  const { L } = useTheme();
  const [copy, setCopy] = useState<CopyState>("idle");
  const manualRef = useRef<HTMLTextAreaElement>(null);
  const fix = view.fix;
  const text = fix
    ? correctedQuestionText(fix.question, { correct: L.copyCorrectMark, explanation: L.copyExplanation })
    : "";
  const unproven = fix !== undefined && view.hero.verdict.code !== "REPAIRED";

  useEffect(() => {
    if (copy !== "copied") return;
    const timer = setTimeout(() => setCopy("idle"), COPY_RESET_MS);
    return () => clearTimeout(timer);
  }, [copy]);
  useEffect(() => {
    if (copy !== "manual") return;
    manualRef.current?.focus();
    manualRef.current?.select();
  }, [copy]);

  const onCopy = useCallback(async () => {
    const clipboard = typeof navigator !== "undefined" ? navigator.clipboard : undefined;
    if (!clipboard?.writeText) return setCopy("manual");
    try {
      await clipboard.writeText(text);
      setCopy("copied");
    } catch {
      setCopy("manual");
    }
  }, [text]);

  return (
    <div className="res-foot" data-testid="results-footer">
      {fix && (
        <div className="res-copy">
          {unproven && (
            <p className="res-copy-unproven" id="copy-unproven" data-testid="copy-unproven">
              {L.copyUnproven}
            </p>
          )}
          {copy === "manual" && (
            <>
              <p className="res-copy-manual">{L.copyManual}</p>
              <label htmlFor="copy-manual-text" className="sr-only">
                {L.copyTextLabel}
              </label>
              <textarea
                id="copy-manual-text"
                ref={manualRef}
                className="res-copy-text"
                data-testid="copy-manual"
                readOnly
                rows={Math.min(12, text.split("\n").length + 1)}
                value={text}
              />
            </>
          )}
        </div>
      )}
      <div className="res-foot-buttons">
        {fix && (
          <button
            type="button"
            className="res-copy-button"
            data-testid="copy-fix"
            aria-describedby={unproven ? "copy-unproven" : undefined}
            onClick={() => void onCopy()}
          >
            {copy === "copied" ? L.copied : L.copyFix}
          </button>
        )}
        {onNext && (
          <button
            type="button"
            className="button-primary res-next"
            data-testid="next-question"
            onClick={onNext}
          >
            {L.again}
          </button>
        )}
      </div>
      <p className="sr-only" role="status" aria-live="polite" data-testid="copy-live">
        {copy === "copied" ? L.copied : copy === "manual" ? L.copyManual : ""}
      </p>
    </div>
  );
}
