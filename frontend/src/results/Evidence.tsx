import { useTheme } from "../themes/ThemeContext";
import { Text, useDimensionName } from "./parts";
import type { EvidenceView } from "./resultsView";

/**
 * Evidence (Req 9.2): the citations exactly as the report carries them (the backend's ledger keeps
 * only chunks actually retrieved), the unresolved findings as recorded (a REPAIRED report may still
 * carry some; they never change the verdict), and the content-free screening records.
 */
export function Evidence({ evidence }: { evidence: EvidenceView }) {
  const { L } = useTheme();
  const name = useDimensionName();
  return (
    <div className="res-ev" data-testid="evidence">
      <h3 className="res-sub">{L.citationsTitle}</h3>
      {evidence.citations.length > 0 ? (
        <ul className="res-ev-list" data-testid="citations">
          {evidence.citations.map((c, i) => (
            <li key={`${c.chunkId}-${i}`} className="res-ev-item">
              <code>{c.chunkId}</code> · <span className="res-tag">{L.basis.SUPPLIED_GUIDELINES}</span>{" "}
              <span className="muted">({L.citationBasis})</span> — <Text item={c.supports} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="res-ev-item" data-testid="citations-none">
          {L.none}
        </p>
      )}

      <h3 className="res-sub">{L.unresolvedTitle}</h3>
      {evidence.findings.length > 0 ? (
        <ul className="res-ev-list" data-testid="unresolved-findings">
          {evidence.findings.map((f, i) => (
            <li key={i} className="res-ev-item">
              <Text item={f.text} />
              <span className="muted">
                {" "}
                · {f.dimension ? name(f.dimension) : L.notReported} ·{" "}
                {f.resolved === true
                  ? L.findingResolved
                  : f.resolved === false
                    ? L.findingOpen
                    : L.findingResolvedUnknown}
                {f.reason && (
                  <>
                    {" "}
                    · <code>{f.reason}</code>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="res-ev-item">{L.none}</p>
      )}

      <h3 className="res-sub">{L.screeningTitle}</h3>
      <p className="muted">{L.screeningNote}</p>
      {evidence.screening.length > 0 ? (
        <ul className="res-ev-list" data-testid="security-findings">
          {evidence.screening.map((s, i) => (
            <li key={i} className="res-ev-item">
              <code>{s.kind.raw || L.notReported}</code> {L.screeningSource}{" "}
              <code>{s.source || L.notReported}</code>
            </li>
          ))}
        </ul>
      ) : (
        <p className="res-ev-item">{L.none}</p>
      )}
    </div>
  );
}
