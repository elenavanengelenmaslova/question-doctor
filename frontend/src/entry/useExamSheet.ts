import { useCallback, useEffect, useRef, useState } from "react";

/**
 * The prototypes' phone breakpoint: at or below it the exam session panel is hidden and opens as a
 * bottom sheet from the session chip (containment-flow.html, mad-scientist-flow.html,
 * pro-mockup.html: `@media (max-width: 760px)`).
 */
export const PHONE_QUERY = "(max-width: 760px)";
/** The panel's first field: where the chip sends focus on a wide screen and where the sheet opens. */
export const SESSION_FIRST_FIELD = "field-session-preset";

function phoneNow(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(PHONE_QUERY).matches;
}

/** Opens a collapsed `<details>` around the element so it can take focus. */
export function revealAndFocus(id: string): void {
  const el = document.getElementById(id);
  const details = el?.closest("details");
  if (details && !details.open) details.open = true;
  el?.focus();
}

/**
 * Where the exam session panel is shown. Wide screens: the panel sits beside the form, so "show"
 * just moves focus to a field in it. Phones: "show" opens the bottom sheet (a modal dialog) and
 * remembers what had focus; "close" gives focus back to it. Growing past the breakpoint closes the
 * sheet (the panel is then visible beside the form anyway).
 */
export function useExamSheet() {
  const [isPhone, setIsPhone] = useState(phoneNow);
  const [open, setOpen] = useState(false);
  const [focusId, setFocusId] = useState(SESSION_FIRST_FIELD);
  const returnTo = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(PHONE_QUERY);
    const onChange = () => {
      setIsPhone(mq.matches);
      if (!mq.matches) setOpen(false);
    };
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  const show = useCallback((fieldId: string = SESSION_FIRST_FIELD) => {
    if (!phoneNow()) {
      revealAndFocus(fieldId);
      return;
    }
    setIsPhone(true);
    const active = document.activeElement;
    returnTo.current = active instanceof HTMLElement && active !== document.body ? active : null;
    setFocusId(fieldId);
    setOpen(true);
  }, []);

  const close = useCallback(() => setOpen(false), []);

  // Focus goes back once the sheet is gone (after the panel has released its focus trap).
  const shown = open && isPhone;
  useEffect(() => {
    if (shown || !returnTo.current) return;
    const back = returnTo.current;
    returnTo.current = null;
    if (back.isConnected) back.focus();
  }, [shown]);

  return { isPhone, open: shown, focusId, show, close };
}

export type ExamSheet = ReturnType<typeof useExamSheet>;
