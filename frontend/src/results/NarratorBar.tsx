import { useTheme } from "../themes/ThemeContext";
import type { NarrationState } from "./useNarration";

/**
 * The narrator bar of the prototypes (`.narbar`, Req 10.6–10.7): which wording is shown, what the
 * narrator may change, and the "show original wording" toggle. Not rendered when narration is off
 * (Professional, flag off), so those screens show the original wording with no bar.
 *
 * The label sits in one polite live region that stays mounted from "narrating…" to the outcome,
 * so a screen reader hears the change. The toggle is a pressed/not-pressed button with a fixed
 * name (WCAG 2.5.3), shown only when narrated texts exist.
 */
export function NarratorBar({
  narration,
  showOriginal,
  onToggle,
}: {
  narration: NarrationState;
  showOriginal: boolean;
  onToggle: () => void;
}) {
  const { L } = useTheme();
  if (narration.status === "off") return null;
  const ready = narration.status === "ready";
  const label =
    narration.status === "loading"
      ? L.narrating
      : narration.status === "limited"
        ? L.narrationLimited
        : narration.status === "unavailable"
          ? L.narrationUnavailable
          : showOriginal
            ? L.narratedOff
            : L.narratedOn;
  return (
    <div
      className="narbar"
      data-testid="narrator-bar"
      data-status={narration.status}
      data-wording={ready && !showOriginal ? "narrated" : "original"}
    >
      <span className="narbar-label" role="status" aria-live="polite">
        <span className="narbar-mark" aria-hidden="true">
          ✦
        </span>{" "}
        {label}
      </span>
      {ready && <small>{L.narratedNote}</small>}
      {ready && (
        <button
          type="button"
          className="linkbtn narbar-toggle"
          aria-pressed={showOriginal}
          data-testid="narrator-toggle"
          onClick={onToggle}
        >
          {L.showOriginal}
        </button>
      )}
    </div>
  );
}
