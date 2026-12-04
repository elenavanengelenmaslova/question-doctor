import { diffWords, REWRITE_THRESHOLD, unchangedShare } from "../domain/presentation";
import type { AnswerOption, OriginalQuestion } from "../domain/types";
import { useTheme } from "../themes/ThemeContext";
import { BasisLine, Text, useDimensionName, VerdictBadge } from "./parts";
import type { FixView } from "./resultsView";

function Diffed({ before, after }: { before: string; after: string }) {
  const { L } = useTheme();
  const parts = diffWords(before, after);
  if (before !== after && unchangedShare(parts) < REWRITE_THRESHOLD) {
    return (
      <>
        <span className="badge tone-warn">
          <span className="raw">{L.rewritten}</span>
        </span>{" "}
        <ins className="diff-added diff-rewritten">{after}</ins>
      </>
    );
  }
  return (
    <>
      {parts.map((p, i) =>
        p.kind === "same" ? (
          <span key={i}>{p.text}</span>
        ) : p.kind === "added" ? (
          <ins key={i} className="diff-added">
            {p.text}
          </ins>
        ) : (
          <del key={i} className="diff-removed">
            {p.text}
          </del>
        ),
      )}
    </>
  );
}

function Option({
  o,
  changed,
  children,
}: {
  o: AnswerOption;
  changed?: boolean;
  children?: React.ReactNode;
}) {
  const { L } = useTheme();
  return (
    <li
      className={`res-opt${o.isCorrect ? " is-key" : ""}${changed ? " is-changed" : ""}`}
      data-option={o.id}
    >
      <b className="res-opt-id">{o.id.toUpperCase()}</b> {children ?? o.text}
      {o.isCorrect && <span className="key-mark"> {L.keyMark}</span>}
      {o.explanation && <span className="res-opt-ex">{o.explanation}</span>}
    </li>
  );
}

/**
 * The corrected question (Req 9.2): the original, unchanged, next to the complete proposal, then
 * the change list and the revalidation exactly as the backend reported them. A suggestion only.
 */
export function Fix({ fix, original }: { fix: FixView | undefined; original: OriginalQuestion }) {
  const { L } = useTheme();
  const name = useDimensionName();
  if (!fix) return <p data-testid="no-proposal">{L.noFix}</p>;
  const rv = fix.revalidation;
  return (
    <div className="res-fix" data-testid="repair">
      <p className="res-proposal-note muted">
        {L.proposalLabel} <code>{fix.proposalId || L.notReported}</code> · {L.proposalNote}
      </p>
      <div className="res-cmp">
        <div className="res-q" data-testid="original-question">
          <h3>{L.originalTitle}</h3>
          <p>{original.stem}</p>
          <ol>
            {original.options.map((o) => (
              <Option key={o.id} o={o} />
            ))}
          </ol>
        </div>
        <div className="res-q" data-testid="proposed-question">
          <h3>{L.correctedTitle}</h3>
          <p>
            <Diffed before={original.stem} after={fix.question.stem} />
          </p>
          <ol>
            {fix.optionRows
              .filter((r) => r.proposed)
              .map((r) => (
                <Option
                  key={r.id}
                  o={r.proposed!}
                  changed={r.added || r.textChanged || r.correctnessChanged || r.explanationChanged}
                >
                  {r.original ? (
                    <Diffed before={r.original.text} after={r.proposed!.text} />
                  ) : (
                    <ins className="diff-added">{r.proposed!.text}</ins>
                  )}
                  {r.correctnessChanged && (
                    <>
                      {" "}
                      <span className="badge tone-warn">
                        {r.proposed!.isCorrect ? L.keyNowCorrect : L.keyNowIncorrect}
                      </span>
                    </>
                  )}
                </Option>
              ))}
            {fix.optionRows
              .filter((r) => r.removed && r.original)
              .map((r) => (
                <li key={r.id} className="res-opt is-changed" data-option={r.id}>
                  <b className="res-opt-id">{r.id.toUpperCase()}</b>{" "}
                  <del className="diff-removed">{r.original!.text}</del>
                </li>
              ))}
          </ol>
        </div>
      </div>

      <h3 className="res-sub">{L.changesTitle}</h3>
      <p className="muted res-sub-note">
        {fix.changes.source === "agent" ? L.changesByAgent : L.changesComputed}
      </p>
      {fix.headline && (
        <p className="res-headline" data-testid="fix-headline">
          {L.mainChange} <code>{fix.headline.target || L.notReported}</code>
          {fix.headline.what && <> — {fix.headline.what}</>}
        </p>
      )}
      {fix.changes.items.length > 0 ? (
        <ul className="res-chg-list" data-testid="change-list">
          {fix.changes.items.map((c, i) => (
            <li key={i}>
              <code>{c.target || L.notReported}</code> — <Text item={c.what} />
              {c.why && (
                <span className="muted">
                  {" "}
                  · <Text item={c.why} />
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>{L.none}</p>
      )}

      <section className="res-reval" aria-labelledby="res-reval-title" data-testid="revalidation">
        <h3 className="res-sub" id="res-reval-title">
          {L.factRecheck}
        </h3>
        {rv ? (
          <>
            <p>
              {L.structuralCheck}{" "}
              <span
                className={`badge tone-${rv.structural === "valid" ? "ok" : rv.structural === "invalid" ? "bad" : "unknown"}`}
              >
                <span className="raw">{rv.structural.toUpperCase()}</span>
              </span>{" "}
              <span
                className={`badge tone-${rv.complete === true ? "ok" : rv.complete === false ? "warn" : "unknown"}`}
              >
                <span className="raw">
                  {rv.complete === true
                    ? L.revalComplete
                    : rv.complete === false
                      ? L.revalIncomplete
                      : L.notReported}
                </span>
              </span>
            </p>
            {rv.violations.length > 0 && (
              <ul data-testid="structural-violations">
                {rv.violations.map((v, i) => (
                  <li key={i}>
                    <code>{v.code}</code>: {v.message}
                  </li>
                ))}
              </ul>
            )}
            {rv.assessments.length > 0 ? (
              <ul className="res-reval-list" data-testid="revalidation-review">
                {rv.assessments.map((a, i) => (
                  <li key={`${a.dimension.raw}-${i}`} data-dimension={a.dimension.raw}>
                    <span className="res-reval-name">{name(a.dimension)}</span>{" "}
                    <VerdictBadge tone={a.tone} value={a.verdict} />
                    <BasisLine a={a} />
                    <Text item={a.explanation} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">{L.noReReview}</p>
            )}
          </>
        ) : (
          <p className="muted">{L.noRevalidation}</p>
        )}
      </section>
    </div>
  );
}
