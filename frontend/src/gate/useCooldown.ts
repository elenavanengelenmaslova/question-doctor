import { useCallback, useEffect, useState } from "react";

/** About one email per address per minute (measured, design.md task 1.2): the resend wait. */
export const RESEND_COOLDOWN_SECONDS = 60;

/**
 * A countdown in whole seconds. `start()` (re)starts it at `seconds`; `remaining` is 0 when the
 * action is available again. Based on the wall clock, so a throttled background tab stays correct.
 */
export function useCooldown(seconds = RESEND_COOLDOWN_SECONDS) {
  const [until, setUntil] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (until === null) return;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (t >= until) setUntil(null);
    };
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [until]);

  const start = useCallback(() => {
    const t = Date.now();
    setNow(t);
    setUntil(t + seconds * 1000);
  }, [seconds]);

  const remaining = until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));
  return { remaining, start };
}
