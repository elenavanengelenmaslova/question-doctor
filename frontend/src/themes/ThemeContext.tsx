import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { LEXICON, type Lexicon, type ThemeId } from "./lexicon";

export type { ThemeId };

/** The three themes, left to right as on the Gate's doors and in the top-bar switch. */
export const THEME_IDS: readonly ThemeId[] = ["containment", "mad", "pro"];
/** Design: the last chosen theme, default Containment Lab (Req 3.3, 6.5). */
export const DEFAULT_THEME: ThemeId = "containment";
/** The one storage key for the theme (design.md: "A door click stores the door as `qd.theme`"). */
export const THEME_STORAGE_KEY = "qd.theme";
/** The spec-08 key. Read once, migrated into `qd.theme`, then removed. */
export const LEGACY_THEME_STORAGE_KEY = "questiondoctor.theme";

/** Spec-08 theme ids and the lexicon id each one became. */
const LEGACY_IDS: Readonly<Record<string, ThemeId>> = {
  "mad-scientist": "mad",
  academic: "pro",
};

export function isThemeId(v: unknown): v is ThemeId {
  return typeof v === "string" && (THEME_IDS as readonly string[]).includes(v);
}

/** A current id as is, a spec-08 id as its new id, anything else `null`. */
export function migrateThemeId(v: unknown): ThemeId | null {
  if (isThemeId(v)) return v;
  if (typeof v === "string" && Object.hasOwn(LEGACY_IDS, v)) return LEGACY_IDS[v]!;
  return null;
}

/** Writes the theme to storage. Storage may be unavailable (private mode): the theme then lasts this visit. */
export function storeTheme(theme: ThemeId): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    /* storage unavailable */
  }
}

/**
 * The stored theme, migrating old data on the way: an old id under `qd.theme` or anything under the
 * spec-08 key becomes the new id under `qd.theme`, and the spec-08 key is removed. The spec-08 key
 * wins when it holds a known id, because the spec-08 app wrote it on every theme change (the door
 * key only on a door click). Unknown values give `null`; any storage error gives `null`.
 */
export function readStoredTheme(): ThemeId | null {
  try {
    const storage = window.localStorage;
    const current = storage.getItem(THEME_STORAGE_KEY);
    const legacy = storage.getItem(LEGACY_THEME_STORAGE_KEY);
    const theme = migrateThemeId(legacy) ?? migrateThemeId(current);
    if (legacy !== null) storage.removeItem(LEGACY_THEME_STORAGE_KEY);
    if (theme && theme !== current) storage.setItem(THEME_STORAGE_KEY, theme);
    return theme;
  } catch {
    return null;
  }
}

/** A `?theme=` link (demo recordings) for this visit, then storage, then the default. */
export function initialTheme(): ThemeId {
  const fromUrl = migrateThemeId(new URLSearchParams(window.location.search).get("theme"));
  const stored = readStoredTheme();
  if (fromUrl) {
    if (fromUrl !== stored) storeTheme(fromUrl);
    return fromUrl;
  }
  return stored ?? DEFAULT_THEME;
}

/**
 * Plays the theme's scare and calls `apply` while the screen is dark (`useScareHost` in
 * scares/ScareOverlay.tsx; the app wires it through `ThemeWithScares`). Without one the theme
 * applies at once, which is also what Professional and reduced motion get.
 */
export type ScareRunner = (to: ThemeId, apply: () => void) => void;

interface ThemeValue {
  theme: ThemeId;
  /** Every UI word of the active theme. */
  L: Lexicon;
  /** Applies and stores a theme at once (no scare). */
  setTheme: (t: ThemeId) => void;
  /** A user's theme choice: the scare first (when a runner is given), then the theme. */
  switchTheme: (t: ThemeId) => void;
}

const Ctx = createContext<ThemeValue | null>(null);

/** Holds only the theme id. It sits beside the inspection state, never above it. */
export function ThemeProvider({
  children,
  initial,
  runScare,
}: {
  children: ReactNode;
  initial?: ThemeId;
  runScare?: ScareRunner;
}) {
  // `initial` (tests) overrides storage for this render and is not stored: only a choice is.
  const [theme, setThemeState] = useState<ThemeId>(() => initial ?? initialTheme());

  // The CSS selects every token by `[data-theme]` on <html>.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // Stored on every choice, not in an effect on `theme`: a sign-up door stores its theme without
  // applying it, so re-choosing the theme already shown must still overwrite the stored one.
  const setTheme = useCallback((t: ThemeId) => {
    storeTheme(t);
    setThemeState(t);
  }, []);

  const switchTheme = useCallback(
    (t: ThemeId) => {
      if (runScare) runScare(t, () => setTheme(t));
      else setTheme(t);
    },
    [runScare, setTheme],
  );

  const value = useMemo(
    () => ({ theme, L: LEXICON[theme], setTheme, switchTheme }),
    [theme, setTheme, switchTheme],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme(): ThemeValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useTheme must be used inside ThemeProvider");
  return v;
}
