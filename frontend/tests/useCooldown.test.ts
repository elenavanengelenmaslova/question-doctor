import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RESEND_COOLDOWN_SECONDS, useCooldown } from "../src/gate/useCooldown";

describe("useCooldown", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is available (0) until started", () => {
    const { result } = renderHook(() => useCooldown());
    expect(result.current.remaining).toBe(0);
  });

  it("counts down in whole seconds from the resend wait to 0", () => {
    expect(RESEND_COOLDOWN_SECONDS).toBe(60);
    const { result } = renderHook(() => useCooldown());
    act(() => result.current.start());
    expect(result.current.remaining).toBe(60);
    act(() => vi.advanceTimersByTime(1_000));
    expect(result.current.remaining).toBe(59);
    act(() => vi.advanceTimersByTime(29_000));
    expect(result.current.remaining).toBe(30);
    act(() => vi.advanceTimersByTime(29_500));
    expect(result.current.remaining).toBe(1); // rounds up: never says 0 before it is over
    act(() => vi.advanceTimersByTime(500));
    expect(result.current.remaining).toBe(0);
  });

  it("stops ticking once it reaches 0", () => {
    const { result } = renderHook(() => useCooldown(2));
    act(() => result.current.start());
    act(() => vi.advanceTimersByTime(2_000));
    expect(result.current.remaining).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("restart sets the full wait again", () => {
    const { result } = renderHook(() => useCooldown(10));
    act(() => result.current.start());
    act(() => vi.advanceTimersByTime(7_000));
    expect(result.current.remaining).toBe(3);
    act(() => result.current.start());
    expect(result.current.remaining).toBe(10);
    act(() => vi.advanceTimersByTime(10_000));
    expect(result.current.remaining).toBe(0);
  });

  it("follows the wall clock, so a throttled tab that skipped ticks is still right", () => {
    const { result } = renderHook(() => useCooldown());
    act(() => result.current.start());
    // The clock jumps without the interval running (as in a background tab); the next tick catches up.
    act(() => {
      vi.setSystemTime(Date.now() + 45_000);
      vi.advanceTimersByTime(250);
    });
    expect(result.current.remaining).toBe(15);
  });
});
