import { act, render, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LEXICON, signatureRegex, uiStrings, withoutThemeNames, type ThemeId } from "../src/themes/lexicon";
import {
  DEFAULT_THEME,
  LEGACY_THEME_STORAGE_KEY,
  THEME_IDS,
  THEME_STORAGE_KEY,
  ThemeProvider,
  migrateThemeId,
  readStoredTheme,
  useTheme,
  type ScareRunner,
} from "../src/themes/ThemeContext";

/** Task 2.1: ThemeContext on the lexicon ids, persisted in `qd.theme`, spec-08 data migrated (Req 6.5). */
function mount(runScare?: ScareRunner) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ThemeProvider runScare={runScare}>{children}</ThemeProvider>
  );
  return renderHook(() => useTheme(), { wrapper });
}
const stored = () => [
  window.localStorage.getItem(THEME_STORAGE_KEY),
  window.localStorage.getItem(LEGACY_THEME_STORAGE_KEY),
];

afterEach(() => {
  vi.restoreAllMocks();
  delete document.documentElement.dataset.theme;
});

describe("ThemeContext", () => {
  it("defaults to Containment Lab and stores nothing until a theme is chosen", () => {
    const { result } = mount();
    expect(DEFAULT_THEME).toBe("containment");
    expect(result.current.theme).toBe("containment");
    expect(document.documentElement.dataset.theme).toBe("containment");
    expect(stored()).toEqual([null, null]);
  });

  it("a chosen theme is stored under qd.theme and restored on the next visit", () => {
    const first = mount();
    act(() => first.result.current.switchTheme("mad"));
    expect(first.result.current.theme).toBe("mad");
    expect(document.documentElement.dataset.theme).toBe("mad");
    expect(stored()).toEqual(["mad", null]);
    first.unmount();

    const next = mount();
    expect(next.result.current.theme).toBe("mad");
    expect(document.documentElement.dataset.theme).toBe("mad");
  });

  it("re-choosing the shown theme overwrites a theme stored without being applied (sign-up door)", () => {
    const { result } = mount();
    window.localStorage.setItem(THEME_STORAGE_KEY, "mad");
    act(() => result.current.setTheme("containment"));
    expect(stored()).toEqual(["containment", null]);
  });

  it.each([
    [LEGACY_THEME_STORAGE_KEY, "containment", "containment"],
    [LEGACY_THEME_STORAGE_KEY, "mad-scientist", "mad"],
    [LEGACY_THEME_STORAGE_KEY, "academic", "pro"],
    [THEME_STORAGE_KEY, "mad-scientist", "mad"],
    [THEME_STORAGE_KEY, "academic", "pro"],
  ])("%s=%s is migrated to qd.theme=%s and the spec-08 key removed", (key, old, now) => {
    window.localStorage.setItem(key, old);
    const { result } = mount();
    expect(result.current.theme).toBe(now);
    expect(document.documentElement.dataset.theme).toBe(now);
    expect(stored()).toEqual([now, null]);
  });

  it("the spec-08 key wins over qd.theme (it tracked every applied theme) and is removed", () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "mad");
    window.localStorage.setItem(LEGACY_THEME_STORAGE_KEY, "academic");
    expect(readStoredTheme()).toBe("pro");
    expect(stored()).toEqual(["pro", null]);
  });

  it.each(["", "Mad", "professional", "mad-scientist ", "{}", "__proto__", "toString"])(
    "an unknown stored value %j falls back to the default",
    (garbage) => {
      window.localStorage.setItem(THEME_STORAGE_KEY, garbage);
      window.localStorage.setItem(LEGACY_THEME_STORAGE_KEY, garbage);
      const { result } = mount();
      expect(result.current.theme).toBe(DEFAULT_THEME);
      expect(window.localStorage.getItem(LEGACY_THEME_STORAGE_KEY)).toBeNull();
    },
  );

  it("storage that throws (private mode) gives the default and switching still works", () => {
    const boom = () => {
      throw new DOMException("denied", "SecurityError");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(boom);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(boom);
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(boom);
    const { result } = mount();
    expect(result.current.theme).toBe(DEFAULT_THEME);
    act(() => result.current.switchTheme("pro"));
    expect(result.current.theme).toBe("pro");
    expect(document.documentElement.dataset.theme).toBe("pro");
  });

  it("a ?theme= link applies for the visit, old ids included", () => {
    window.history.replaceState(null, "", "/?theme=academic");
    const { result } = mount();
    expect(result.current.theme).toBe("pro");
  });

  it.each(THEME_IDS)("L is the lexicon of the active theme (%s)", (id) => {
    const { result } = mount();
    act(() => result.current.setTheme(id));
    expect(result.current.L).toBe(LEXICON[id]);
  });

  it("Professional exposes no themed words", () => {
    const { result } = mount();
    act(() => result.current.setTheme("pro"));
    const { L } = result.current;
    expect(L.signature).toEqual([]);
    expect(L.vocabulary).toEqual([]);
    // Theme names are allowed (the switch names all three); nothing else may be another theme's.
    const words = uiStrings(L).map(withoutThemeNames);
    for (const other of ["containment", "mad"] as ThemeId[]) {
      const re = signatureRegex(LEXICON[other].signature)!;
      expect(words.filter((w) => re.test(w))).toEqual([]);
    }
  });

  it("switchTheme hands the change to the scare runner, which applies it while dark", () => {
    let pending: (() => void) | null = null;
    const runScare = vi.fn<ScareRunner>((_to, apply) => {
      pending = apply;
    });
    const { result } = mount(runScare);
    act(() => result.current.switchTheme("mad"));
    expect(runScare).toHaveBeenCalledWith("mad", expect.any(Function));
    expect(result.current.theme).toBe("containment");
    act(() => pending!());
    expect(result.current.theme).toBe("mad");
    expect(stored()).toEqual(["mad", null]);
  });

  it("useTheme outside the provider is a bug and says so", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    function Orphan() {
      useTheme();
      return null;
    }
    expect(() => render(<Orphan />)).toThrow("useTheme must be used inside ThemeProvider");
  });

  it("migrateThemeId maps exactly the spec-08 ids", () => {
    expect(migrateThemeId("mad-scientist")).toBe("mad");
    expect(migrateThemeId("academic")).toBe("pro");
    expect(migrateThemeId("containment")).toBe("containment");
    expect(migrateThemeId(null)).toBeNull();
    expect(migrateThemeId(42)).toBeNull();
  });
});
