import { fill } from "../themes/lexicon";
import { useTheme } from "../themes/ThemeContext";
import type { KeySide, ReportView } from "./resultsView";

const keyIds = (k: KeySide | undefined, none: string) =>
  k && k.ids.length > 0 ? k.ids.map((id) => id.toUpperCase()).join(", ") : none;

/**
 * The verdict hero (Req 9.2): the themed word for the backend's verdict with the raw value next to
 * it, then the facts the report carries (answer key before → after, attempts, re-check, citations).
 * Nothing is computed here: every value comes from the view, which passes the backend's through.
 */
export function Hero({ view }: { view: ReportView }) {
  const { L } = useTheme();
  const { hero, keyChange } = view;
  const v = hero.verdict;
  const word = v.code === "unknown" ? L.unknownValue : L.verdict[v.code];
  const structure =
    hero.recheck?.structural === "valid"
      ? L.structureValid
      : hero.recheck?.structural === "invalid"
        ? L.structureInvalid
        : L.structureUnknown;
  return (
    <section
      className={`res-hero verdict-${v.code}`}
      aria-labelledby="res-verdict-title"
      data-testid="verdict"
      data-verdict={v.code}
    >
      <div>
        <p className="res-hero-label" id="res-verdict-title">
          {L.finalVerdict}
        </p>
        <div className="res-hero-word">{word}</div>
      </div>
      <div className="res-hero-facts">
        <span>
          {L.factVerdict} <code data-testid="verdict-raw">{v.raw || L.notReported}</code>
        </span>
        <span data-testid="fact-key">
          {L.factKey} <code>{keyIds(keyChange.original, L.keyNone)}</code> →{" "}
          <code>{keyChange.proposed ? keyIds(keyChange.proposed, L.keyNone) : L.keyNone}</code>
        </span>
        <span data-testid="fact-attempts">
          {L.factAttempts} <code>{hero.attempts ?? L.notReported}</code>
        </span>
        <span data-testid="fact-recheck">
          {L.factRecheck}{" "}
          {hero.recheck ? (
            <>
              {structure}
              {hero.recheck.complete === false && <> · {L.revalIncomplete}</>} ·{" "}
              {fill(L.recheckCount, {
                clear: hero.recheck.clear,
                total: hero.recheck.total,
                word: L.factRecheckClear,
              })}
            </>
          ) : (
            L.notRevalidated
          )}
        </span>
        <span data-testid="fact-cited">
          {L.factCited} <code>{hero.citedCount}</code>
        </span>
      </div>
      <p className="res-hero-note">{L.verdictNote}</p>
      {hero.featureUnavailable && (
        <p className="res-hero-note" data-testid="feature-unavailable">
          {L.featureUnavailable}
        </p>
      )}
    </section>
  );
}

/** The before/after answer-key card, only when the proposal changes which options are correct. */
export function KeyChange({ view }: { view: ReportView }) {
  const { L } = useTheme();
  const k = view.keyChange;
  if (!k.changed || !k.proposed) return null;
  return (
    <div className="res-keyswap" data-testid="key-change">
      <div className="res-key res-key-from">
        <small>{L.originalKey}</small>
        <b>{keyIds(k.original, L.keyNone)}</b> {k.original.texts.join(" / ")}
      </div>
      <div className="res-key-arrow" aria-hidden="true">
        ⟶
      </div>
      <div className="res-key res-key-to">
        <small>{L.correctedKey}</small>
        <b>{keyIds(k.proposed, L.keyNone)}</b> {k.proposed.texts.join(" / ")}
      </div>
    </div>
  );
}
