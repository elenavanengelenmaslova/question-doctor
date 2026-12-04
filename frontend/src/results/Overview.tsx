import { useId } from "react";
import { useTheme } from "../themes/ThemeContext";
import { BasisLine, Text, useDimensionName, VerdictBadge } from "./parts";
import type { DimensionView } from "./resultsView";

const FLASK = "M24 4h14v24l20 42a8 8 0 0 1-7 12H11a8 8 0 0 1-7-12l20-42z";

/**
 * A decorative flask (Mad Scientist skin, mad-scientist-flow.html). Only CSS shows it, and only in
 * that theme; its state (calm, bubbling, smoking, dashed) follows the tile's `data-tone`, so it
 * repeats the verdict the badge already states in words. Hidden from assistive technology.
 */
function Flask() {
  const clip = `res-flask-${useId().replace(/:/g, "")}`;
  return (
    <svg className="res-flask" viewBox="0 0 62 84" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={clip}>
          <path d={FLASK} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect className="res-flask-glassfill" width="62" height="84" />
        <rect className="res-flask-liquid" width="62" height="84" />
        <circle className="res-flask-bubble" cx="18" cy="76" r="2" />
        <circle className="res-flask-bubble" cx="30" cy="76" r="3" />
        <circle className="res-flask-bubble" cx="42" cy="76" r="2" />
      </g>
      <path className="res-flask-glass" d={FLASK} />
      <rect className="res-flask-cork" x="21" y="0" width="20" height="6" rx="2" />
      <circle className="res-flask-smoke" cx="24" cy="6" r="9" />
      <circle className="res-flask-smoke" cx="32" cy="6" r="9" />
      <circle className="res-flask-smoke" cx="40" cy="6" r="9" />
    </svg>
  );
}

/**
 * Overview tiles (Req 9.2): one per reviewed dimension, its verdict (and the re-check's, when it
 * differs), the evidence basis and the first sentence. A tile opens that dimension in Findings.
 */
export function Overview({
  dimensions,
  onOpen,
}: {
  dimensions: DimensionView[];
  onOpen: (dimensionRaw: string) => void;
}) {
  const { L } = useTheme();
  const name = useDimensionName();
  if (dimensions.length === 0) return <p className="muted">{L.noReview}</p>;
  return (
    <ul className="res-tiles" data-testid="overview">
      {dimensions.map((d, i) => (
        <li key={`${d.dimension.raw}-${i}`}>
          <button
            type="button"
            className="res-tile"
            data-dimension={d.dimension.raw}
            data-tone={d.tone}
            aria-labelledby={`res-tile-${i} res-tile-v-${i}`}
            onClick={() => onOpen(d.dimension.raw)}
          >
            <Flask />
            <span className="res-tile-name" id={`res-tile-${i}`}>
              {name(d.dimension)}
            </span>
            <span className="res-tile-verdicts" id={`res-tile-v-${i}`}>
              <VerdictBadge tone={d.tone} value={d.verdict} />
              {d.after && d.after.verdict.raw !== d.verdict.raw && (
                <>
                  <span aria-hidden="true">→</span>
                  <span className="sr-only">{L.afterFix}</span>
                  <VerdictBadge tone={d.after.tone} value={d.after.verdict} />
                </>
              )}
            </span>
            <BasisLine a={d} />
            <span className="res-tile-summary">
              <Text item={d.explanation} full={false} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
