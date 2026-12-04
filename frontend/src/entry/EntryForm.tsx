import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { InspectionRequest, RequestFormat } from "../domain/types";
import { LIMITS, type EntryStep, type FieldErrors } from "../domain/validation";
import { SAMPLES } from "../samples/samples";
import { fill } from "../themes/lexicon";
import { useTheme } from "../themes/ThemeContext";
import { AnswerRow } from "./AnswerRow";
import { Extras } from "./Extras";
import { FieldError } from "./FieldError";
import { answerLetter } from "./skins";
import { Stepper } from "./Stepper";
import type { Entry } from "./useEntry";

interface Props {
  disabled: boolean;
  onSubmit: (request: InspectionRequest) => void;
  /** Owned by the parent (useEntry) so a theme switch or an ended session never clears the input. */
  entry: Entry;
  /** The exam session chip, shown under the steps (prototypes). */
  sessionChip?: ReactNode;
  /**
   * A submit failed on a field of the exam session panel: show that field (focus it beside the
   * form, or open the phone bottom sheet on it). Gets the field's element id.
   */
  onSessionError?: (fieldId: string) => void;
}

/** The element to focus for an error at `path` (a list-level error focuses the first answer). */
function focusTarget(path: string): string {
  if (path === "options") return "field-options.0.text";
  if (path === "chunks") return "add-note";
  if (path.startsWith("session.")) return `field-session-${path.slice("session.".length)}`;
  return `field-${path}`;
}

const isExtrasPath = (p: string) => p === "objective" || p === "chunks" || p.startsWith("chunks.");
const FORMATS: RequestFormat[] = ["SINGLE_ANSWER", "MULTIPLE_ANSWER"];

/**
 * The question entry in two steps (Req 8.1), skinned per theme (Req 6.1, entry/skins.ts +
 * entry.css): 1 the question and its format, 2 the answers with the correct ones ticked, plus the
 * collapsed extras (learning objective, reference notes). State, validation and the stored draft
 * live in useEntry; the exam session is set in ExamSessionPanel beside it.
 *
 * Focus: Next opens step 2 on the first answer (or stays on the question with its error); Back
 * returns to the question; adding an answer focuses it; removing one focuses the answer now in
 * its place (or the last one); a failed submit focuses the first field with an error, opening its
 * explanation or the extras first. Add/remove are also announced in a polite live region.
 */
export function EntryForm({ disabled, onSubmit, entry, sessionChip, onSessionError }: Props) {
  const { L } = useTheme();
  const { draft, step, errors } = entry;
  // Where focus goes after the next render (set by the handlers).
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    const id = focusNext.current;
    focusNext.current = null;
    if (id) document.getElementById(id)?.focus();
  });
  // Explanations the user opened or closed, by the draft's option key; unset: open if it has text.
  const [expOpen, setExpOpen] = useState<Record<string, boolean>>({});
  // The extras block; unset: open if the question already has an objective or notes.
  const [extrasOpen, setExtrasOpen] = useState<boolean | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const isExpOpen = (i: number) => {
    const o = draft.options[i]!;
    return expOpen[o.id] ?? (o.explanation.trim() !== "" || !!errors[`options.${i}.explanation`]);
  };
  const extrasShown =
    extrasOpen ??
    (draft.objective.trim() !== "" || draft.chunks.length > 0 || Object.keys(errors).some(isExtrasPath));

  function firstErrorOf(found: FieldErrors, onStep: EntryStep): string | undefined {
    const paths = Object.keys(found);
    return onStep === 1 ? paths.find((p) => p === "stem") : paths.find((p) => p !== "stem");
  }

  /** Makes the field of `path` visible (its explanation or the extras) before it is focused. */
  function reveal(path: string) {
    const exp = /^options\.(\d+)\.explanation$/.exec(path);
    if (exp) {
      const o = draft.options[Number(exp[1])];
      if (o) setExpOpen((s) => ({ ...s, [o.id]: true }));
    }
    if (isExtrasPath(path)) setExtrasOpen(true);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (step === 1) {
      focusNext.current = entry.next() ? "field-options.0.text" : "field-stem";
      return;
    }
    const request = entry.submit();
    if (request) {
      onSubmit(request);
      return;
    }
    const all = entry.allErrors;
    const path = firstErrorOf(all, 1) ?? firstErrorOf(all, 2);
    if (!path) return;
    if (path.startsWith("session.")) {
      onSessionError?.(focusTarget(path));
      return;
    }
    reveal(path);
    focusNext.current = focusTarget(path);
  }

  function addAnswer() {
    const n = draft.options.length;
    if (n >= LIMITS.optionsMax) return;
    entry.addOption();
    focusNext.current = `field-options.${n}.text`;
    setAnnouncement(fill(L.answerAdded, { letter: answerLetter(n) }));
  }

  function removeAnswer(i: number) {
    const n = draft.options.length;
    if (n <= LIMITS.optionsMin) return;
    const id = draft.options[i]!.id;
    entry.removeOption(i);
    // a later answer reusing this key must not inherit the removed row's open explanation
    setExpOpen((s) => {
      const rest = { ...s };
      delete rest[id];
      return rest;
    });
    focusNext.current = `field-options.${Math.min(i, n - 2)}.text`;
    setAnnouncement(fill(L.answerRemoved, { count: n - 1 }));
  }

  function addNote() {
    const n = draft.chunks.length;
    if (n >= LIMITS.chunksMax) return;
    entry.addChunk();
    focusNext.current = `field-chunks.${n}.text`;
  }

  function removeNote(i: number) {
    const left = draft.chunks.length - 1;
    entry.removeChunk(i);
    focusNext.current = left > 0 ? `field-chunks.${Math.min(i, left - 1)}.text` : "add-note";
  }

  const errorCount = Object.keys(errors).length;
  const canAdd = draft.options.length < LIMITS.optionsMax;
  const canRemove = draft.options.length > LIMITS.optionsMin;

  return (
    <section className="panel entry" aria-labelledby="submit-title">
      <div className="panel-title">
        <h2 id="submit-title">{L.entryTitle}</h2>
        <div className="button-row">
          <label htmlFor="sample-select" className="sr-only">
            {L.sampleLabel}
          </label>
          <select
            id="sample-select"
            defaultValue=""
            disabled={disabled}
            onChange={(e) => {
              const s = SAMPLES.find((x) => x.id === e.target.value);
              if (s) {
                entry.load(s.draft);
                setExpOpen({});
                setExtrasOpen(null);
              }
              e.target.value = "";
            }}
          >
            <option value="">{L.loadExample}</option>
            {SAMPLES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="button-small"
            disabled={disabled}
            onClick={() => {
              entry.clear();
              setExpOpen({});
              setExtrasOpen(null);
              focusNext.current = "field-stem";
            }}
          >
            {L.clear}
          </button>
        </div>
      </div>

      <Stepper step={step} />
      {sessionChip}

      <form
        onSubmit={submit}
        noValidate
        aria-labelledby="submit-title"
        aria-describedby={errorCount ? "form-error-summary" : undefined}
        data-step={step}
      >
        {errorCount > 0 && (
          <div className="alert alert-request-error" id="form-error-summary" role="alert">
            {errorCount === 1 ? L.errOneField : fill(L.errFields, { count: errorCount })} {L.errNothingSent}
          </div>
        )}

        {/* Both steps stay mounted (as in the prototypes); the inactive one is hidden. */}
        <div className="entry-step" data-testid="entry-step-1" hidden={step !== 1}>
          <label htmlFor="field-stem" className="entry-label">
            {L.questionLabel}
          </label>
          <p className="entry-hint" id="stem-hint">
            {L.questionHint}
          </p>
          <textarea
            id="field-stem"
            rows={5}
            maxLength={LIMITS.stemMax + 500}
            placeholder={L.questionPlaceholder}
            value={draft.stem}
            onChange={(e) => entry.update({ stem: e.target.value })}
            aria-describedby={errors.stem ? "stem-error stem-hint" : "stem-hint"}
            aria-invalid={errors.stem ? true : undefined}
          />
          <FieldError id="stem" errors={errors} />

          <fieldset className="format">
            <legend className="entry-label">{L.formatLabel}</legend>
            <div className="format-choices">
              {FORMATS.map((f) => {
                const on = draft.format === f;
                return (
                  <label key={f} className={on ? "format-choice is-on" : "format-choice"}>
                    <input
                      className="format-input"
                      type="radio"
                      name="format"
                      value={f}
                      checked={on}
                      onChange={() => entry.setFormat(f)}
                    />
                    <span className="format-name">
                      <span className="format-dot" aria-hidden="true">
                        {on ? "◉ " : "○ "}
                      </span>
                      {f === "SINGLE_ANSWER" ? L.single : L.multi}
                    </span>
                    <small>{f === "SINGLE_ANSWER" ? L.singleHint : L.multiHint}</small>
                  </label>
                );
              })}
            </div>
          </fieldset>
        </div>

        <div className="entry-step" data-testid="entry-step-2" hidden={step !== 2}>
          <fieldset
            className="answers"
            aria-describedby={errors.options ? "options-error mark-hint" : "mark-hint"}
          >
            <legend className="entry-label">{L.answersLabel}</legend>
            <p className="entry-hint" id="mark-hint">
              {draft.format === "SINGLE_ANSWER" ? L.markSingle : L.markMulti}
            </p>
            <FieldError id="options" errors={errors} />
            {/* the fieldset groups the ticks; single answer: one native radio group (name "correct") */}
            <div className="answer-list">
              {draft.options.map((o, i) => (
                <AnswerRow
                  key={o.id}
                  index={i}
                  option={o}
                  format={draft.format}
                  open={isExpOpen(i)}
                  onToggle={() => setExpOpen((s) => ({ ...s, [o.id]: !isExpOpen(i) }))}
                  onChange={(patch) => entry.updateOption(i, patch)}
                  onRemove={() => removeAnswer(i)}
                  canRemove={canRemove}
                  errors={errors}
                />
              ))}
            </div>
            <div className="rowtools">
              <button
                type="button"
                className="linkbtn"
                id="add-answer"
                disabled={!canAdd}
                onClick={addAnswer}
              >
                {L.addAnswer}
              </button>
              <span className="entry-hint">{L.answersHint}</span>
            </div>
          </fieldset>

          <Extras
            draft={draft}
            errors={errors}
            open={extrasShown}
            onOpenChange={setExtrasOpen}
            onObjective={(objective) => entry.update({ objective })}
            onChunk={entry.updateChunk}
            onAddChunk={addNote}
            onRemoveChunk={removeNote}
          />
        </div>

        <p className="sr-only" aria-live="polite" data-testid="entry-announcer">
          {announcement}
        </p>

        <div className="entry-footer">
          {step === 2 ? (
            <button
              type="button"
              className="button-back"
              disabled={disabled}
              onClick={() => {
                entry.back();
                focusNext.current = "field-stem";
              }}
            >
              {L.back}
            </button>
          ) : (
            <span />
          )}
          {step === 1 ? (
            <button type="submit" className="button-primary" key="next">
              {L.next}
            </button>
          ) : (
            <button type="submit" className="button-primary" key="submit" disabled={disabled}>
              {L.submit}
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
