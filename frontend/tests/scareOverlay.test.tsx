import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { existsSync, statSync } from "node:fs";
import { useLayoutEffect } from "react";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeSwitcher } from "../src/components/ThemeSwitcher";
import { LEXICON, type ThemeId } from "../src/themes/lexicon";
import { useTheme } from "../src/themes/ThemeContext";
import { READY_TIMEOUT_MS, SCARE_CLIPS, clipLengthMs, scareTimeline } from "../src/themes/scares/clips";
import { ThemeWithScares } from "../src/themes/scares/ScareOverlay";

/**
 * Task 2.3 (Req 6.2–6.3): the scare overlay with a mocked HTMLMediaElement (jsdom plays no video).
 * `readyState` and `duration` are what the browser would report; `play()` resolves unless a test
 * makes it reject. Timers are fake, so each phase of the prototype timeline is stepped explicitly.
 */
let readyState = 0;
let duration = Number.NaN;
let playResult: () => Promise<void> = () => Promise.resolve();
const play = vi.fn(() => playResult());
const pause = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  readyState = 0;
  duration = Number.NaN;
  playResult = () => Promise.resolve();
  play.mockClear();
  pause.mockClear();
  vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockImplementation(() => readyState);
  vi.spyOn(HTMLMediaElement.prototype, "duration", "get").mockImplementation(() => duration);
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(play);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(pause);
});
afterEach(() => {
  cleanup(); // unmount a running scare while the media mocks are still in place
  vi.useRealTimers();
  vi.restoreAllMocks();
  Reflect.deleteProperty(window, "matchMedia");
  delete document.documentElement.dataset.theme;
});

const handle: { api: ReturnType<typeof useTheme> | null } = { api: null };
function Probe() {
  const t = useTheme();
  useLayoutEffect(() => {
    handle.api = t;
  });
  return (
    <div>
      <output data-testid="theme">{t.theme}</output>
      <button type="button">origin</button>
      <ThemeSwitcher />
    </div>
  );
}
function mount(initial: ThemeId = "pro") {
  return render(
    <ThemeWithScares initial={initial}>
      <Probe />
    </ThemeWithScares>,
  );
}
const overlay = () => screen.queryByTestId("scare");
const htmlTheme = () => document.documentElement.dataset.theme;
const video = () => screen.getByTestId("scare-clip") as HTMLVideoElement;
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const switchTo = (t: ThemeId) => act(() => handle.api!.switchTheme(t));
const reduceMotion = (matches: boolean) =>
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn((q: string) => ({ matches: matches && q.includes("reduce"), media: q })),
  });

describe("scare clip registry", () => {
  it("has a clip per scary theme (webm first, mp4 fallback) and none for Professional", () => {
    expect(SCARE_CLIPS.containment?.kind).toBe("zombie");
    expect(SCARE_CLIPS.mad?.kind).toBe("scientist");
    expect(SCARE_CLIPS.pro).toBeNull();
    expect(SCARE_CLIPS.containment!.sources).toEqual([
      { src: "/scares/zombie-lunge.webm", type: "video/webm" },
      { src: "/scares/zombie-lunge.mp4", type: "video/mp4" },
    ]);
    expect(SCARE_CLIPS.mad!.sources.map((s) => s.src)).toEqual([
      "/scares/scientist-lunge.webm",
      "/scares/scientist-lunge.mp4",
    ]);
  });

  it("every registered file exists in public/ and is not empty", () => {
    for (const clip of [SCARE_CLIPS.containment!, SCARE_CLIPS.mad!])
      for (const s of clip.sources) {
        const file = resolve(__dirname, "../public", `.${s.src}`);
        expect(existsSync(file), file).toBe(true);
        expect(statSync(file).size).toBeGreaterThan(0);
      }
  });

  it("plans with the reported length, else the measured one, never above the cap", () => {
    const clip = SCARE_CLIPS.mad!;
    expect(clipLengthMs(clip, 4.042)).toBe(4042);
    expect(clipLengthMs(clip, Number.NaN)).toBe(clip.fallbackDurationMs);
    expect(clipLengthMs(clip, Infinity)).toBe(clip.fallbackDurationMs);
    expect(clipLengthMs(clip, 0)).toBe(clip.fallbackDurationMs);
    expect(clipLengthMs(clip, 600)).toBe(clip.maxDurationMs);
  });

  it("timelines match the prototypes (zombie ≈ 0.38 s + clip, scientist ≈ clip + 0.55 s)", () => {
    const sum = (k: "zombie" | "scientist", ms: number) => scareTimeline(k, ms).reduce((a, s) => a + s.ms, 0);
    expect(sum("zombie", 3542)).toBe(380 + 3542);
    expect(sum("scientist", 4042)).toBe(4042 + 550);
    expect(scareTimeline("zombie", 3542).map((s) => s.phase)).toEqual(["breach", "lunge", "fade"]);
    expect(scareTimeline("scientist", 4042).map((s) => s.phase)).toEqual(["lunge", "zap", "flash", "fade"]);
  });
});

describe("ScareOverlay", () => {
  it("waits for canplay, then plays the clip through the timeline and closes", () => {
    mount("pro");
    switchTo("mad");
    expect(overlay()).toHaveAttribute("data-phase", "dark");
    expect(screen.getByRole("dialog", { name: LEXICON.mad.scareTitle })).toBeInTheDocument();
    expect(play).not.toHaveBeenCalled();

    duration = 4.042;
    act(() => video().dispatchEvent(new Event("canplay")));
    advance(0);
    expect(overlay()).toHaveAttribute("data-phase", "lunge");
    expect(play).toHaveBeenCalledTimes(1);

    advance(4042 - 330);
    expect(overlay()).toHaveAttribute("data-phase", "zap");
    advance(90 + 140);
    expect(overlay()).toHaveAttribute("data-phase", "fade");
    advance(650);
    expect(overlay()).toBeNull();
    expect(htmlTheme()).toBe("mad");
    expect(window.localStorage.getItem("qd.theme")).toBe("mad");
  });

  it("an already playable clip starts at once (no canplay wait)", () => {
    readyState = 4;
    mount("pro");
    switchTo("containment");
    advance(0);
    expect(overlay()).toHaveAttribute("data-phase", "breach");
    advance(380);
    expect(overlay()).toHaveAttribute("data-phase", "lunge");
    expect(play).toHaveBeenCalledTimes(1);
    expect(document.body).toHaveClass("scare-shake");
    advance(3542 - 500);
    expect(overlay()).toHaveAttribute("data-phase", "fade");
    expect(document.body).not.toHaveClass("scare-shake");
    advance(500);
    expect(overlay()).toBeNull();
  });

  it("applies the theme while the screen is black, before the overlay closes", () => {
    mount("pro");
    switchTo("containment");
    expect(overlay()).not.toBeNull();
    expect(htmlTheme()).toBe("containment");
    expect(screen.getByTestId("theme")).toHaveTextContent("containment");
  });

  it("a clip that never becomes playable: after the timeout the theme stays applied and the overlay closes", () => {
    mount("pro");
    switchTo("containment");
    advance(READY_TIMEOUT_MS - 1);
    expect(overlay()).not.toBeNull();
    advance(1);
    expect(overlay()).toBeNull();
    expect(htmlTheme()).toBe("containment");
    expect(play).not.toHaveBeenCalled();
  });

  it("a clip whose last source fails closes at once", () => {
    mount("pro");
    switchTo("mad");
    const sources = video().querySelectorAll("source");
    act(() => sources[0]!.dispatchEvent(new Event("error"))); // the browser tries the next source
    expect(overlay()).not.toBeNull();
    act(() => sources[1]!.dispatchEvent(new Event("error")));
    expect(overlay()).toBeNull();
    expect(htmlTheme()).toBe("mad");
  });

  it("autoplay refused (play rejects): closes, theme applied", async () => {
    readyState = 4;
    playResult = () => Promise.reject(new DOMException("blocked", "NotAllowedError"));
    mount("pro");
    switchTo("mad");
    await act(async () => {
      vi.advanceTimersByTime(0);
      await Promise.resolve();
    });
    expect(overlay()).toBeNull();
    expect(htmlTheme()).toBe("mad");
  });

  it("the Skip button (focused, named from the lexicon) skips", () => {
    mount("pro");
    switchTo("containment");
    const skip = screen.getByRole("button", { name: LEXICON.containment.scareSkip });
    expect(skip).toHaveFocus();
    fireEvent.click(skip);
    expect(overlay()).toBeNull();
    expect(htmlTheme()).toBe("containment");
    expect(pause).toHaveBeenCalled();
  });

  it("Esc skips, and so does a click anywhere on the overlay", () => {
    readyState = 4;
    mount("pro");
    switchTo("mad");
    advance(500);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(overlay()).toBeNull();

    switchTo("containment");
    fireEvent.click(overlay()!);
    expect(overlay()).toBeNull();
    expect(htmlTheme()).toBe("containment");
    advance(10_000); // the cancelled timeline does nothing later
    expect(overlay()).toBeNull();
  });

  it("returns focus to where it was and makes the page behind inert meanwhile", () => {
    const { container } = mount("pro");
    const origin = screen.getByRole("button", { name: "origin" });
    origin.focus();
    switchTo("mad");
    expect(container).toHaveAttribute("inert");
    expect(container).toHaveAttribute("aria-hidden", "true");
    // Hidden from the accessibility tree: only the overlay's button is reachable by role.
    expect(screen.queryByRole("button", { name: "origin" })).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(container).not.toHaveAttribute("inert");
    expect(container).not.toHaveAttribute("aria-hidden");
    expect(origin).toHaveFocus();
    expect(document.querySelector(".scare-host")).toBeNull();
  });

  it("Professional never shows a scare", () => {
    mount("containment");
    switchTo("pro");
    expect(overlay()).toBeNull();
    expect(htmlTheme()).toBe("pro");
    expect(play).not.toHaveBeenCalled();
  });

  it("choosing Professional during a scare closes it and applies Professional", () => {
    mount("pro");
    switchTo("mad");
    switchTo("pro");
    expect(overlay()).toBeNull();
    expect(htmlTheme()).toBe("pro");
  });

  it("reduced motion: no overlay, no video, the theme applies at once", () => {
    reduceMotion(true);
    mount("pro");
    switchTo("containment");
    expect(overlay()).toBeNull();
    expect(htmlTheme()).toBe("containment");
    switchTo("mad");
    expect(overlay()).toBeNull();
    expect(htmlTheme()).toBe("mad");
    expect(play).not.toHaveBeenCalled();
  });

  it("without reduced motion a matchMedia query still plays the scare", () => {
    reduceMotion(false);
    mount("pro");
    switchTo("mad");
    expect(overlay()).not.toBeNull();
  });

  it("rapid switches: one overlay at a time, the last choice wins", () => {
    readyState = 4;
    mount("pro");
    const origin = screen.getByRole("button", { name: "origin" });
    origin.focus();
    switchTo("mad");
    switchTo("containment");
    switchTo("mad");
    expect(document.querySelectorAll("[data-testid=scare]")).toHaveLength(1);
    expect(overlay()).toHaveAttribute("data-scare-theme", "mad");
    expect(htmlTheme()).toBe("mad");
    advance(4042 + 550);
    expect(overlay()).toBeNull();
    expect(htmlTheme()).toBe("mad");
    expect(window.localStorage.getItem("qd.theme")).toBe("mad");
    expect(origin).toHaveFocus(); // focus from before the first scare of the chain
  });

  it("every switch into a scary theme plays its scare again", () => {
    mount("pro");
    for (const t of ["containment", "mad", "containment", "pro", "mad"] as const) {
      switchTo(t);
      if (t === "pro") expect(overlay()).toBeNull();
      else expect(overlay()).toHaveAttribute("data-scare-theme", t);
      fireEvent.keyDown(document, { key: "Escape" });
      expect(htmlTheme()).toBe(t);
    }
  });

  it("the top-bar switch: another theme scares, re-choosing the shown theme does nothing", () => {
    mount("containment");
    const option = (t: ThemeId) => document.querySelector<HTMLButtonElement>(`[data-theme-option=${t}]`)!;
    fireEvent.click(option("containment"));
    expect(overlay()).toBeNull();
    fireEvent.click(option("mad"));
    expect(overlay()).toHaveAttribute("data-scare-theme", "mad");
  });
});
