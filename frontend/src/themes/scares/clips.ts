import type { ThemeId } from "../lexicon";

/**
 * The scare clips (design.md: "clip registry {containment: zombie-lunge, mad: scientist-lunge}";
 * files `public/scares/{zombie,scientist}-lunge.{webm,mp4}`, as the prototypes play them).
 * Professional has no scare. WebM (VP9) is listed first, MP4 (H.264) is the fallback for browsers
 * without VP9 (older Safari). The clips have no audio track; they play muted anyway, which is what
 * lets them autoplay without a user gesture (and `playsInline` keeps iOS from going full screen).
 *
 * No poster: a poster would show a still of the character before the timeline starts. The overlay
 * is black until the clip can play instead (Req 6.3, at most READY_TIMEOUT_MS).
 */
export type ScareKind = "zombie" | "scientist";

export interface ScareSource {
  src: string;
  type: "video/webm" | "video/mp4";
}

export interface ScareClip {
  kind: ScareKind;
  sources: readonly ScareSource[];
  /** The clip's length (measured with ffprobe), used while the browser reports none. */
  fallbackDurationMs: number;
  /** The longest the clip part may run whatever the file reports, so a bad header never traps the user. */
  maxDurationMs: number;
}

const base = import.meta.env.BASE_URL;
const sources = (name: string): ScareSource[] => [
  { src: `${base}scares/${name}.webm`, type: "video/webm" },
  { src: `${base}scares/${name}.mp4`, type: "video/mp4" },
];

export const SCARE_CLIPS: Readonly<Record<ThemeId, ScareClip | null>> = {
  containment: {
    kind: "zombie",
    sources: sources("zombie-lunge"),
    fallbackDurationMs: 3542,
    maxDurationMs: 5000,
  },
  mad: {
    kind: "scientist",
    sources: sources("scientist-lunge"),
    fallbackDurationMs: 4042,
    maxDurationMs: 5000,
  },
  pro: null,
};

/** Req 6.3: wait at most this long for the clip to be playable; then the theme applies without it. */
export const READY_TIMEOUT_MS = 1500;

/**
 * The timeline after the clip is playable, in the prototypes' timings
 * (containment-flow.html `zombieScare`, mad-scientist-flow.html `scientistScare`).
 * The clip starts playing when the `lunge` phase begins.
 *
 * zombie:    breach text flickers (380) → lights dip, red flash, the zombie lunges in, clip plays
 *            (clip − 500) → zombie, dark and red light fade out together (500)
 * scientist: clip plays on black, slight push-in (clip − 330) → lightning flash rises (90) →
 *            the clip and the dark go under the flash (140) → the flash fades out (650)
 */
export type ScarePhase = "dark" | "breach" | "lunge" | "zap" | "flash" | "fade";

export function scareTimeline(kind: ScareKind, clipMs: number): { phase: ScarePhase; ms: number }[] {
  if (kind === "zombie")
    return [
      { phase: "breach", ms: 380 },
      { phase: "lunge", ms: Math.max(0, clipMs - 500) },
      { phase: "fade", ms: 500 },
    ];
  return [
    { phase: "lunge", ms: Math.max(0, clipMs - 330) },
    { phase: "zap", ms: 90 },
    { phase: "flash", ms: 140 },
    { phase: "fade", ms: 650 },
  ];
}

/** The clip length to plan with: what the browser reports, else the measured length, never above the cap. */
export function clipLengthMs(clip: ScareClip, reportedSeconds: number | undefined): number {
  const reported =
    reportedSeconds !== undefined && Number.isFinite(reportedSeconds) && reportedSeconds > 0
      ? reportedSeconds * 1000
      : clip.fallbackDurationMs;
  return Math.min(reported, clip.maxDurationMs);
}
