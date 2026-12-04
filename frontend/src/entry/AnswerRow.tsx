import type { RequestFormat } from "../domain/types";
import type { DraftOption, FieldErrors } from "../domain/validation";
import { fill } from "../themes/lexicon";
import { useTheme } from "../themes/ThemeContext";
import { FieldError, invalidProps } from "./FieldError";
import { answerLetter, SKINS } from "./skins";

interface Props {
  index: number;
  option: DraftOption;
  format: RequestFormat;
  /** Whether the explanation field is shown (the letter toggles it, as in the prototypes). */
  open: boolean;
  onToggle: () => void;
  onChange: (patch: Partial<DraftOption>) => void;
  onRemove: () => void;
  canRemove: boolean;
  errors: FieldErrors;
}

/**
 * One answer (Req 8.1): letter, text, the correct-answer tick, remove, and the optional explanation
 * the letter opens. The same parts in every theme; entry.css draws the Containment row, the
 * Mad Scientist vial (a coloured letter vial and a glowing tick) and the Professional row.
 *
 * The tick is a real radio (single answer, one group `correct`) or checkbox (multiple answer),
 * visually hidden over its drawn box so click, Space and the arrow keys work as native controls.
 * Its accessible name says which answer it marks; the drawn box and the "CORRECT?" word are
 * decorative. Field ids (`field-options.<i>.text` / `.explanation`) are what errors focus.
 */
export function AnswerRow({
  index,
  option,
  format,
  open,
  onToggle,
  onChange,
  onRemove,
  canRemove,
  errors,
}: Props) {
  const { L, theme } = useTheme();
  const skin = SKINS[theme];
  const letter = answerLetter(index);
  const textPath = `options.${index}.text`;
  const expPath = `options.${index}.explanation`;
  const single = format === "SINGLE_ANSWER";
  const classes = ["answer-row", option.isCorrect && "is-key", open && "is-open"].filter(Boolean).join(" ");

  const letterButton = (
    <button
      type="button"
      className="answer-letter"
      aria-label={fill(L.explainToggle, { letter })}
      aria-expanded={open}
      aria-controls={`answer-exp-${index}`}
      onClick={onToggle}
    >
      {letter}
    </button>
  );
  const mark = (
    <label className="answer-mark">
      <input
        className="mark-input"
        type={single ? "radio" : "checkbox"}
        name="correct"
        checked={option.isCorrect}
        aria-label={fill(L.markCorrectLabel, { correct: L.correct, letter })}
        onChange={(e) => onChange({ isCorrect: e.target.checked })}
      />
      <i className={single ? "mark-box mark-radio" : "mark-box mark-check"} aria-hidden="true" />
      {skin.markWord && (
        <span className="mark-word" aria-hidden="true">
          {option.isCorrect ? L.correct : L.correctUnmarked}
        </span>
      )}
    </label>
  );

  return (
    <div className={classes} data-testid={`option-${index}`}>
      {skin.markFirst ? mark : letterButton}
      <div className="answer-text">
        <label htmlFor={`field-${textPath}`} className="sr-only">
          {fill(L.answerTextLabel, { letter })}
        </label>
        <input
          id={`field-${textPath}`}
          type="text"
          placeholder={fill(L.answerPlaceholder, { letter })}
          value={option.text}
          onChange={(e) => onChange({ text: e.target.value })}
          {...invalidProps(errors, textPath)}
        />
      </div>
      {skin.markFirst ? letterButton : mark}
      <button
        type="button"
        className="answer-remove"
        aria-label={fill(L.removeAnswer, { letter })}
        disabled={!canRemove}
        onClick={onRemove}
      >
        <span aria-hidden="true">✕</span>
      </button>
      <div className="answer-errors">
        <FieldError id={textPath} errors={errors} />
      </div>
      <div className="answer-exp" id={`answer-exp-${index}`} hidden={!open}>
        <label htmlFor={`field-${expPath}`} className="sr-only">
          {fill(L.answerExplanationLabel, { letter })}
        </label>
        <input
          id={`field-${expPath}`}
          type="text"
          placeholder={L.explanationPlaceholder}
          value={option.explanation}
          onChange={(e) => onChange({ explanation: e.target.value })}
          {...invalidProps(errors, expPath)}
        />
        <FieldError id={expPath} errors={errors} />
      </div>
    </div>
  );
}
