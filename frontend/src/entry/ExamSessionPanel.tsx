import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { DifficultyLevel } from "../domain/types";
import type { FieldErrors } from "../domain/validation";
import { useTheme } from "../themes/ThemeContext";
import { EXAM_PRESETS, LEVELS, OTHER, sessionLabel, type ExamSession } from "./examSession";
import type { Entry } from "./useEntry";
import { revealAndFocus, type ExamSheet } from "./useExamSheet";

const PANEL_ID = "exam-session";
const TITLE_ID = "session-title";
/** How long "saved" shows after a change (prototypes: 1.4 s). */
export const SAVED_NOTE_MS = 1400;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/** The elements Tab can reach inside `root`: not hidden, not inside a closed `<details>`. */
function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => {
    if (el.closest("[hidden]")) return false;
    const details = el.closest("details");
    return !details || details.open || el.tagName === "SUMMARY";
  });
}

function FieldError({ id, errors }: { id: string; errors: FieldErrors }) {
  const m = errors[id];
  return m ? (
    <p className="field-error" id={`${id}-error`}>
      {m}
    </p>
  ) : null;
}

interface Props {
  entry: Entry;
  sheet: ExamSheet;
}

/**
 * The session chip above the steps (prototypes): the exam currently set, and the way to change it.
 * Wide screens: moves focus into the panel beside the form. Phones: opens the bottom sheet.
 */
export function ExamSessionChip({ entry, sheet }: Props) {
  const { L } = useTheme();
  const invalid = Object.keys(entry.sessionErrors).length > 0;
  return (
    <button
      type="button"
      className={`session-chip${invalid ? " session-chip-invalid" : ""}`}
      data-testid="session-chip"
      aria-controls={PANEL_ID}
      {...(sheet.isPhone ? { "aria-haspopup": "dialog" as const, "aria-expanded": sheet.open } : {})}
      onClick={() => sheet.show()}
    >
      <span aria-hidden="true">📘</span>
      <span className="sr-only">{L.sessionTitle}: </span>
      <span className="session-chip-label">{sessionLabel(entry.session, L.sessionNone)}</span>
      <span aria-hidden="true"> · </span>
      <span>{L.sessionChange}</span>
    </button>
  );
}

/**
 * The exam session panel (Req 8.3): set once, used for every question until changed.
 * - Exam: "none", the prototypes' presets (fill name, code and level), or "Other…" revealing name and
 *   code fields.
 * - Target level: the API's four levels, or "Other…" revealing a text field; that text is sent
 *   inside the style guidelines (examSession.ts `sentStyleGuidelines`).
 * - Style guidelines, collapsed.
 * Wide screens: a side panel (`<aside>`). Phones (≤ 760 px): hidden until the chip opens it as a
 * bottom sheet, a modal dialog with a focus trap, Esc and "Done" to close, focus given back, and the
 * page behind locked from scrolling. Every word comes from the lexicon.
 */
export function ExamSessionPanel({ entry, sheet }: Props) {
  const { L } = useTheme();
  const { session, sessionErrors: errors } = entry;
  const ref = useRef<HTMLElement>(null);
  const modal = sheet.open;
  // Collapsed unless guidelines are already set; then it follows the user (and revealAndFocus).
  const [styleOpen, setStyleOpen] = useState(() => session.styleGuidelines.length > 0);

  // "saved" note after a change by the user (not when a stored session is loaded)
  const [saved, setSaved] = useState(false);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(savedTimer.current), []);
  const markSaved = () => {
    setSaved(true);
    clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setSaved(false), SAVED_NOTE_MS);
  };
  const change = (patch: Partial<ExamSession>) => {
    entry.updateSession(patch);
    markSaved();
  };

  // Focus to set after the next render (a field that appears only after the change, e.g. "Other…").
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    const id = focusNext.current;
    focusNext.current = null;
    if (id) revealAndFocus(id);
  });

  // The sheet is open: focus its field, keep focus inside, lock the page behind it.
  useEffect(() => {
    if (!modal) return;
    revealAndFocus(sheet.focusId);
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    const keepInside = (e: FocusEvent) => {
      const panel = ref.current;
      if (panel && e.target instanceof Node && !panel.contains(e.target)) focusables(panel)[0]?.focus();
    };
    document.addEventListener("focusin", keepInside);
    return () => {
      root.style.overflow = before;
      document.removeEventListener("focusin", keepInside);
    };
  }, [modal, sheet.focusId]);

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (!modal) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      sheet.close();
      return;
    }
    if (e.key !== "Tab" || !ref.current) return;
    const items = focusables(ref.current);
    if (!items.length) return;
    const first = items[0]!;
    const last = items[items.length - 1]!;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  const invalid = (path: string) =>
    errors[path] ? { "aria-invalid": true, "aria-describedby": `${path}-error` } : {};

  return (
    <>
      {modal && <div className="exam-sheet-backdrop" aria-hidden="true" onClick={sheet.close} />}
      <aside
        ref={ref}
        id={PANEL_ID}
        className={`exam-session${modal ? " sheet" : ""}`}
        aria-labelledby={TITLE_ID}
        data-testid="exam-session"
        {...(modal ? { role: "dialog", "aria-modal": true } : {})}
        onKeyDown={onKeyDown}
      >
        <div className="panel exam-session-panel">
          <h2 id={TITLE_ID}>{L.sessionTitle}</h2>
          <p className="muted">{L.sessionHint}</p>

          <div className="field">
            <label htmlFor="field-session-preset">{L.examLabel}</label>
            <select
              id="field-session-preset"
              value={session.preset}
              onChange={(e) => {
                const preset = e.target.value as ExamSession["preset"];
                entry.choosePreset(preset);
                markSaved();
                if (preset === OTHER) focusNext.current = "field-session-examName";
              }}
            >
              <option value="">{L.examNone}</option>
              {EXAM_PRESETS.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.code} · {p.name}
                </option>
              ))}
              <option value={OTHER}>{L.examOther}</option>
            </select>
          </div>

          {session.preset === OTHER && (
            <div className="exam-other" data-testid="exam-other">
              <div className="field">
                <label htmlFor="field-session-examName">{L.examNameLabel}</label>
                <input
                  id="field-session-examName"
                  type="text"
                  placeholder={L.examNamePlaceholder}
                  value={session.examName}
                  onChange={(e) => change({ examName: e.target.value })}
                  {...invalid("session.examName")}
                />
                <FieldError id="session.examName" errors={errors} />
              </div>
              <div className="field">
                <label htmlFor="field-session-examCode">
                  {L.examCodeLabel} <span className="muted">{L.optional}</span>
                </label>
                <input
                  id="field-session-examCode"
                  type="text"
                  placeholder={L.examCodePlaceholder}
                  value={session.examCode}
                  onChange={(e) => change({ examCode: e.target.value })}
                  {...invalid("session.examCode")}
                />
                <FieldError id="session.examCode" errors={errors} />
              </div>
            </div>
          )}

          <div className="field">
            <label htmlFor="field-session-level">{L.levelLabel}</label>
            <select
              id="field-session-level"
              value={session.level}
              onChange={(e) => {
                const level = e.target.value as DifficultyLevel | typeof OTHER | "";
                change({ level });
                if (level === OTHER) focusNext.current = "field-session-levelText";
              }}
            >
              <option value="">{L.levelNone}</option>
              {LEVELS.map((level) => (
                <option key={level} value={level}>
                  {L.levels[level]}
                </option>
              ))}
              <option value={OTHER}>{L.levelOther}</option>
            </select>
          </div>

          {session.level === OTHER && (
            <div className="field" data-testid="level-other">
              <label htmlFor="field-session-levelText">{L.levelTextLabel}</label>
              <input
                id="field-session-levelText"
                type="text"
                placeholder={L.levelTextPlaceholder}
                value={session.levelText}
                onChange={(e) => change({ levelText: e.target.value })}
                aria-describedby={
                  errors["session.levelText"] ? "session.levelText-error level-text-hint" : "level-text-hint"
                }
                {...(errors["session.levelText"] ? { "aria-invalid": true } : {})}
              />
              <p className="muted" id="level-text-hint">
                {L.levelTextHint}
              </p>
              <FieldError id="session.levelText" errors={errors} />
            </div>
          )}

          <details
            className="session-more"
            open={styleOpen}
            onToggle={(e) => setStyleOpen(e.currentTarget.open)}
          >
            <summary>{L.styleLabel}</summary>
            <label htmlFor="field-session-styleGuidelines" className="sr-only">
              {L.styleLabel}
            </label>
            <textarea
              id="field-session-styleGuidelines"
              rows={3}
              placeholder={L.stylePlaceholder}
              value={session.styleGuidelines}
              onChange={(e) => change({ styleGuidelines: e.target.value })}
              {...invalid("session.styleGuidelines")}
            />
            <FieldError id="session.styleGuidelines" errors={errors} />
          </details>

          <p className="session-saved" role="status" data-testid="session-saved">
            {saved ? L.sessionSaved : ""}
          </p>
          {modal && (
            <button type="button" className="button-primary sheet-done" onClick={sheet.close}>
              {L.sessionDone}
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
