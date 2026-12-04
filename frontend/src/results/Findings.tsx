import { useEffect, useRef } from "react";
import { useTheme } from "../themes/ThemeContext";
import { BasisLine, Text, useDimensionName, VerdictBadge } from "./parts";
import type { DimensionView } from "./resultsView";

/**
 * Findings accordions (Req 9.2): each dimension shows its verdict and first sentence; "read more"
 * (a disclosure button with `aria-expanded`) reveals the whole explanation, the evidence basis,
 * the suggestions and the re-check of the proposal for the same dimension.
 */
export function Findings({
  dimensions,
  open,
  onToggle,
}: {
  dimensions: DimensionView[];
  /** Raw dimension values whose details are open. */
  open: ReadonlySet<string>;
  onToggle: (dimensionRaw: string) => void;
}) {
  const { L } = useTheme();
  if (dimensions.length === 0) return <p className="muted">{L.noReview}</p>;
  return (
    <div className="res-findings" data-testid="findings">
      {dimensions.map((d, i) => (
        <Finding
          key={`${d.dimension.raw}-${i}`}
          d={d}
          index={i}
          open={open.has(d.dimension.raw)}
          onToggle={() => onToggle(d.dimension.raw)}
        />
      ))}
    </div>
  );
}

function Finding({
  d,
  index,
  open,
  onToggle,
}: {
  d: DimensionView;
  index: number;
  open: boolean;
  onToggle: () => void;
}) {
  const { L } = useTheme();
  const name = useDimensionName();
  const ref = useRef<HTMLElement>(null);
  const bodyId = `res-finding-${index}`;
  const headId = `res-finding-head-${index}`;
  // Opened from an Overview tile: bring it into view (no smooth scroll, so reduced motion is kept).
  const wasOpen = useRef(open);
  useEffect(() => {
    if (open && !wasOpen.current) ref.current?.scrollIntoView?.({ block: "nearest" });
    wasOpen.current = open;
  }, [open]);
  return (
    <article
      ref={ref}
      className="res-acc"
      data-dimension={d.dimension.raw}
      data-open={open ? "true" : "false"}
      aria-labelledby={headId}
    >
      <div className="res-acc-head">
        <h3 id={headId}>{name(d.dimension)}</h3>
        <VerdictBadge tone={d.tone} value={d.verdict} />
      </div>
      {!open && (
        <p className="res-acc-first">
          <Text item={d.explanation} full={false} />
        </p>
      )}
      <button
        type="button"
        className="res-readmore"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={onToggle}
      >
        {open ? L.showLess : L.readMore}
        <span className="sr-only">: {name(d.dimension)}</span>
      </button>
      <div className="res-acc-body" id={bodyId} hidden={!open}>
        <BasisLine a={d} />
        <p>
          <Text item={d.explanation} />
        </p>
        {d.suggestions.length > 0 && (
          <>
            <h4>{L.suggestionsTitle}</h4>
            <ul>
              {d.suggestions.map((s, i) => (
                <li key={i}>
                  <Text item={s} />
                </li>
              ))}
            </ul>
          </>
        )}
        {d.after && (
          <div className="res-acc-after" data-testid="after">
            {L.afterFix} <VerdictBadge tone={d.after.tone} value={d.after.verdict} />{" "}
            <Text item={d.after.explanation} />
          </div>
        )}
      </div>
    </article>
  );
}
