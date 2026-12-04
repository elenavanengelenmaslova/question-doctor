import type { EntryStep } from "../domain/validation";
import { fill } from "../themes/lexicon";
import { useTheme } from "../themes/ThemeContext";
import { SKINS, type StepState } from "./skins";

const TOTAL = 2;

/**
 * The two-step indicator (Req 8.1) in the theme's look (entry/skins.ts): Containment dots and a
 * dashed line, Mad Scientist test tubes that fill, Professional numbered circles.
 *
 * Accessibility: an ordered list; the current step has `aria-current="step"`, each step is read as
 * "Step n of 2: name" (plus "completed" when done), and a polite live region says which step is
 * open after Next/Back. Markers, lines and the phone bar are decorative (`aria-hidden`).
 */
export function Stepper({ step }: { step: EntryStep }) {
  const { L, theme } = useTheme();
  const skin = SKINS[theme];
  const steps: [EntryStep, string, string][] = [
    [1, L.stepQuestion, L.stepQuestionDesc],
    [2, L.stepAnswers, L.stepAnswersDesc],
  ];
  const stateOf = (n: EntryStep): StepState => (n < step ? "done" : n === step ? "current" : "todo");
  const currentName = steps[step - 1]![1];
  const position = fill(L.stepOf, { n: step, total: TOTAL });

  return (
    <div className="stepper" data-testid="entry-steps">
      <ol aria-label={L.stepsLabel}>
        {steps.map(([n, name, desc]) => {
          const state = stateOf(n);
          return (
            <li key={n} className={`step-${state}`} aria-current={state === "current" ? "step" : undefined}>
              <span className="step-mark" aria-hidden="true">
                {skin.stepMark(n, state)}
              </span>
              <span className="step-text">
                <span className="sr-only">{fill(L.stepOf, { n, total: TOTAL })}: </span>
                <b>
                  <span aria-hidden="true">{skin.stepPrefix(n)}</span>
                  {name}
                </b>
                {desc && <small>{desc}</small>}
                {state === "done" && <span className="sr-only"> ({L.stepCompleted})</span>}
              </span>
              {n < TOTAL && <span className="step-line" aria-hidden="true" />}
            </li>
          );
        })}
      </ol>
      {skin.compactStepper && (
        <div className="step-compact" aria-hidden="true">
          <span>
            {position} · {currentName}
          </span>
          <span className="step-bar">
            <i style={{ width: `${(step / TOTAL) * 100}%` }} />
          </span>
        </div>
      )}
      <p className="sr-only" aria-live="polite" data-testid="step-announcer">
        {position}: {currentName}
      </p>
    </div>
  );
}
