import type { Tone } from "../domain/presentation";
import { fill, type Tone as LexiconTone } from "../themes/lexicon";
import { useTheme } from "../themes/ThemeContext";
import { useNarratedText } from "./narrationContext";
import { splitReadMore, type AssessmentView, type Coded, type TextItem } from "./resultsView";

/** presentation.ts names the "insufficient basis" tone `unknown` (its CSS class); the lexicon `unk`. */
const LEXICON_TONE: Record<Tone, LexiconTone> = { ok: "ok", warn: "warn", bad: "bad", unknown: "unk" };

/**
 * A themed badge word with the backend's own value next to it (Req 7.4). An unrecognised value is
 * shown raw with a plain "unrecognised value" word, never mapped to a themed tone.
 */
export function VerdictBadge({ tone, value }: { tone: Tone; value: Coded<string> }) {
  const { L } = useTheme();
  const known = value.code !== "unknown";
  return (
    <span className={`badge tone-${known ? tone : "unknown"}`} data-tone={known ? tone : "unknown"}>
      {known ? L.tone[LEXICON_TONE[tone]] : L.unknownValue}{" "}
      <span className="raw">{value.raw || L.notReported}</span>
    </span>
  );
}

/**
 * A feedback text. When narration is on (NarrationContext) and the narrator rewrote this item, its
 * wording is shown instead, split for "read more" the same way; otherwise the original, exactly.
 */
export function Text({ item, full = true }: { item: TextItem; full?: boolean }) {
  const narrated = useNarratedText(item.narrationId);
  const text = narrated === undefined ? item.text : splitReadMore(narrated);
  return (
    <span data-narration-id={item.narrationId} data-narrated={narrated === undefined ? undefined : "true"}>
      {full ? text.full : text.summary}
    </span>
  );
}

/** The evidence basis, the model-judgment flag, confidence (or that it is withheld) and depth. */
export function BasisLine({ a }: { a: AssessmentView }) {
  const { L } = useTheme();
  const basisWord = a.basis.code === "unknown" ? L.unknownValue : L.basis[a.basis.code];
  return (
    <p className="res-basis" data-testid="basis">
      <code>{a.basis.raw || L.notReported}</code> · {basisWord}
      {a.modelJudgment && (
        <>
          {" "}
          <span className="res-tag" data-testid="model-judgment">
            {L.modelJudgment}
          </span>
        </>
      )}
      {a.confidence.percent !== undefined && <> · {fill(L.confidence, { n: a.confidence.percent })}</>}
      {a.confidence.withheld && (
        <>
          {" "}
          · <span data-testid="confidence-withheld">{L.confidenceWithheld}</span>
        </>
      )}
      {a.depthOfKnowledge && (
        <>
          {" "}
          · {fill(L.depth, { depth: "" })}
          <code>{a.depthOfKnowledge.raw.toLowerCase()}</code>
        </>
      )}
    </p>
  );
}

/** The display name of a dimension: the theme's name, or the raw value when unrecognised. */
export function useDimensionName() {
  const { L } = useTheme();
  return (d: AssessmentView["dimension"]) =>
    d.code === "unknown" ? d.raw || L.notReported : L.dimension[d.code];
}
