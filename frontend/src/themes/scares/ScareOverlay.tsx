import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { LEXICON, type ThemeId } from "../lexicon";
import { ThemeProvider, type ScareRunner } from "../ThemeContext";
import {
  READY_TIMEOUT_MS,
  SCARE_CLIPS,
  clipLengthMs,
  scareTimeline,
  type ScareClip,
  type ScarePhase,
} from "./clips";
import "./scare.css";

/** `HTMLMediaElement.HAVE_FUTURE_DATA`: the browser can play from the current position. */
const CAN_PLAY = 3;

/** Req 6.3: no scare under `prefers-reduced-motion: reduce` (and none where it cannot be asked). */
export function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * One scare, full screen (Req 6.2–6.3). Black from its first frame; the new theme is applied under
 * the black before the first paint (layout effect), so the old look never shows again. Then it
 * waits for the clip to be playable (at most READY_TIMEOUT_MS) and runs the prototype's timeline.
 * A clip that never becomes playable, fails to load or refuses to play ends the scare at once: the
 * theme is already applied, so a slow or broken video never blocks the switch.
 * Skip: a click anywhere, the Skip button (focused on open), or Esc.
 *
 * `onApply` and `onDone` must be stable for the life of one scare.
 */
export function ScareOverlay({
  theme,
  clip,
  onApply,
  onDone,
}: {
  theme: ThemeId;
  clip: ScareClip;
  onApply: () => void;
  onDone: () => void;
}) {
  const L = LEXICON[theme];
  const videoRef = useRef<HTMLVideoElement>(null);
  const skipRef = useRef<HTMLButtonElement>(null);
  const finished = useRef(false);
  const [phase, setPhase] = useState<ScarePhase>("dark");
  const [clipMs, setClipMs] = useState(clip.fallbackDurationMs);

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    videoRef.current?.pause();
    onDone();
  }, [onDone]);

  // The theme changes while the screen is black: same commit as the overlay, before paint.
  useLayoutEffect(() => {
    onApply();
  }, [onApply]);

  useEffect(() => {
    skipRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      finish();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [finish]);

  // The screen behind shakes while the zombie lunges (prototype: `body.shake`).
  useEffect(() => {
    if (clip.kind !== "zombie" || phase !== "lunge") return;
    document.body.classList.add("scare-shake");
    return () => document.body.classList.remove("scare-shake");
  }, [clip.kind, phase]);

  // Wait until playable, then the timeline. Everything is cancelled when the scare is replaced.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const timers: number[] = [];
    let waiting: number | undefined;
    const later = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));

    const startClip = () => {
      try {
        v.currentTime = 0;
      } catch {
        /* not seekable yet: it starts at 0 anyway */
      }
      // Autoplay refused or the clip broke: end the scare; the theme is already applied.
      Promise.resolve(v.play()).catch(() => finish());
    };
    const run = () => {
      const ms = clipLengthMs(clip, v.duration);
      setClipMs(ms);
      let at = 0;
      for (const step of scareTimeline(clip.kind, ms)) {
        later(at, () => {
          setPhase(step.phase);
          if (step.phase === "lunge") startClip();
        });
        at += step.ms;
      }
      later(at, finish);
    };
    const stopWaiting = () => {
      window.clearTimeout(waiting);
      v.removeEventListener("canplay", onReady);
      v.removeEventListener("error", onError, true);
    };
    function onReady() {
      stopWaiting();
      run();
    }
    // Source errors do not bubble, but a capturing listener on the <video> sees them. Only the
    // video's own error or the last source's means no source is left to try.
    function onError(e: Event) {
      if (e.target !== v && e.target !== v!.lastElementChild) return;
      stopWaiting();
      finish();
    }

    if (v.readyState >= CAN_PLAY) run();
    else {
      v.addEventListener("canplay", onReady);
      v.addEventListener("error", onError, true);
      waiting = window.setTimeout(() => {
        stopWaiting();
        finish();
      }, READY_TIMEOUT_MS);
    }
    return () => {
      stopWaiting();
      timers.forEach((t) => window.clearTimeout(t));
      v.pause();
    };
  }, [clip, finish]);

  return (
    <div
      className="scare"
      role="dialog"
      aria-modal="true"
      aria-label={L.scareTitle}
      data-testid="scare"
      data-scare-theme={theme}
      data-kind={clip.kind}
      data-phase={phase}
      style={{ "--scare-clip-ms": `${clipMs}ms` } as CSSProperties}
      onClick={finish}
    >
      <div className="scare-blackout" />
      {clip.kind === "zombie" ? (
        <>
          <div className="scare-redflash" />
          <p className="scare-breach" aria-hidden="true">
            {L.scareTitle}
          </p>
        </>
      ) : (
        <div className="scare-glow" />
      )}
      <video
        ref={videoRef}
        className="scare-clip"
        data-testid="scare-clip"
        muted
        playsInline
        preload="auto"
        aria-hidden="true"
        tabIndex={-1}
      >
        {clip.sources.map((s) => (
          <source key={s.src} src={s.src} type={s.type} />
        ))}
      </video>
      {clip.kind === "scientist" && <div className="scare-zap" />}
      <button
        ref={skipRef}
        type="button"
        className="scare-skip"
        onClick={(e) => {
          e.stopPropagation();
          finish();
        }}
      >
        {L.scareSkip}
      </button>
    </div>
  );
}

interface ActiveScare {
  key: number;
  theme: ThemeId;
  clip: ScareClip;
  apply: () => void;
}

/**
 * The scare runner for ThemeProvider plus the overlay to render. One overlay at a time: a new
 * choice during a scare replaces it (the last choice wins; the replaced scare is cancelled and its
 * theme was already applied, so it is simply overwritten). Professional, and any choice under
 * reduced motion, applies at once and closes a running scare.
 *
 * While a scare shows, everything else in <body> is `inert` and `aria-hidden`; afterwards focus
 * returns to where it was before the first scare of the chain (if that element is still there).
 */
export function useScareHost(): { runScare: ScareRunner; overlay: ReactNode } {
  const [active, setActive] = useState<ActiveScare | null>(null);
  const current = useRef<ActiveScare | null>(null);
  const counter = useRef(0);
  const returnFocus = useRef<Element | null>(null);
  const [container] = useState(() => {
    const el = document.createElement("div");
    el.className = "scare-host";
    return el;
  });

  const show = useCallback((next: ActiveScare | null) => {
    current.current = next;
    setActive(next);
  }, []);

  const runScare = useCallback<ScareRunner>(
    (theme, apply) => {
      const clip = SCARE_CLIPS[theme];
      if (!clip || prefersReducedMotion()) {
        apply();
        if (current.current) show(null);
        return;
      }
      if (!current.current) returnFocus.current = document.activeElement;
      counter.current += 1;
      show({ key: counter.current, theme, clip, apply });
    },
    [show],
  );

  const onDone = useMemo(() => {
    const key = active?.key;
    return () => {
      if (current.current?.key === key) show(null);
    };
  }, [active?.key, show]);

  const isActive = active !== null;
  // Before paint: the overlay joins <body>, the rest goes inert; undone before focus is restored.
  useLayoutEffect(() => {
    if (!isActive) return;
    document.body.appendChild(container);
    const changed: { el: Element; ariaHidden: string | null }[] = [];
    for (const el of Array.from(document.body.children)) {
      if (el === container || el.hasAttribute("inert") || el.tagName === "SCRIPT") continue;
      changed.push({ el, ariaHidden: el.getAttribute("aria-hidden") });
      el.setAttribute("inert", "");
      el.setAttribute("aria-hidden", "true");
    }
    return () => {
      for (const { el, ariaHidden } of changed) {
        el.removeAttribute("inert");
        if (ariaHidden === null) el.removeAttribute("aria-hidden");
        else el.setAttribute("aria-hidden", ariaHidden);
      }
      container.remove();
    };
  }, [isActive, container]);

  const wasActive = useRef(false);
  useEffect(() => {
    if (isActive) {
      wasActive.current = true;
      return;
    }
    if (!wasActive.current) return;
    wasActive.current = false;
    const el = returnFocus.current;
    returnFocus.current = null;
    if (el instanceof HTMLElement && el.isConnected && el !== document.body)
      el.focus({ preventScroll: true });
  }, [isActive]);

  const overlay = active
    ? createPortal(
        <ScareOverlay
          key={active.key}
          theme={active.theme}
          clip={active.clip}
          onApply={active.apply}
          onDone={onDone}
        />,
        container,
      )
    : null;
  return { runScare, overlay };
}

/** ThemeProvider with the scares wired in: what the app uses (main.tsx). */
export function ThemeWithScares({ children, initial }: { children: ReactNode; initial?: ThemeId }) {
  const { runScare, overlay } = useScareHost();
  return (
    <ThemeProvider initial={initial} runScare={runScare}>
      {children}
      {overlay}
    </ThemeProvider>
  );
}
