import type { ThemeId } from "../themes/lexicon";
import { prefersReducedMotion } from "../themes/scares/ScareOverlay";
import type { ProgressStage } from "./progressView";

interface Props {
  theme: ThemeId;
  stage: ProgressStage;
  /** Submitting or polling: bubbles and the indeterminate bar move. */
  moving: boolean;
}

/**
 * The theme's progress picture (design "Skins": gas-filling jar, rainbow flask, spinner + bar).
 * Decorative only (`aria-hidden`); the stage is in visible text and the live region.
 *
 * The fill level follows the reported stage (`data-stage`, levels in progress.css), never a timer:
 * it does not creep up on its own, so it cannot pretend to know how far the agent has got. Motion
 * (bubbles, colour cycle, spinner, sliding bar) only says "still waiting" and stops under
 * `prefers-reduced-motion` (`data-motion="reduced"`) and once polling stops.
 */
export function ProgressVisual({ theme, stage, moving }: Props) {
  const common = {
    className: `progress-visual progress-visual-${theme}`,
    "aria-hidden": true,
    "data-testid": "progress-visual",
    "data-stage": stage,
    "data-moving": moving ? "true" : "false",
    "data-motion": prefersReducedMotion() ? "reduced" : "full",
  } as const;

  if (theme === "containment")
    return (
      <div {...common}>
        <div className="jar">
          <div className="jar-lid" />
          <div className="jar-glass">
            <div className="jar-gas" />
            <div className="jar-q">?</div>
            <i className="jar-bub" style={{ left: "20%" }} />
            <i className="jar-bub" style={{ left: "53%", animationDelay: "0.8s" }} />
            <i className="jar-bub" style={{ left: "76%", animationDelay: "1.6s" }} />
          </div>
        </div>
      </div>
    );

  if (theme === "mad")
    return (
      <div {...common}>
        <svg className="flask" viewBox="0 0 62 84" focusable="false">
          <defs>
            <clipPath id="qd-progress-flask">
              <path d="M24 4h14v24l20 42a8 8 0 0 1-7 12H11a8 8 0 0 1-7-12l20-42z" />
            </clipPath>
          </defs>
          <g clipPath="url(#qd-progress-flask)">
            <rect width="62" height="84" fill="rgba(255,255,255,.05)" />
            <rect className="flask-liquid" x="0" y="76" width="62" height="84" />
            <circle className="flask-bubble" cx="20" cy="78" r="2" fill="#fff" />
            <circle
              className="flask-bubble"
              cx="32"
              cy="78"
              r="3"
              fill="#fff"
              style={{ animationDelay: "0.7s" }}
            />
            <circle
              className="flask-bubble"
              cx="42"
              cy="78"
              r="2"
              fill="#fff"
              style={{ animationDelay: "1.4s" }}
            />
          </g>
          <path
            d="M24 4h14v24l20 42a8 8 0 0 1-7 12H11a8 8 0 0 1-7-12l20-42z"
            fill="none"
            stroke="rgba(255,255,255,.6)"
            strokeWidth="1.5"
          />
          <rect x="21" y="0" width="20" height="6" rx="2" fill="#7a5a3a" />
        </svg>
      </div>
    );

  return (
    <div {...common}>
      {moving && <div className="loader" />}
      <div className="progress-bar">
        <span />
      </div>
    </div>
  );
}
