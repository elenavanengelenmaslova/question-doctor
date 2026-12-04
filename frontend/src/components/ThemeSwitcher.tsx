import { LEXICON } from "../themes/lexicon";
import { THEME_IDS, useTheme } from "../themes/ThemeContext";

/**
 * Feature E. Changes only the theme id; the inspection state lives elsewhere and is untouched.
 * Visible labels come from the active theme (CONTAIN / MAD SCI / PRO in the themed looks); each
 * button's accessible name is the full theme name, which starts with that label (WCAG 2.5.3).
 */
export function ThemeSwitcher() {
  const { theme, L, switchTheme } = useTheme();
  return (
    <div className="theme-switcher" role="group" aria-label={L.themeSwitchLabel}>
      {THEME_IDS.map((id) => (
        <button
          key={id}
          type="button"
          aria-pressed={theme === id}
          aria-label={LEXICON[id].themeName}
          // Re-choosing the shown theme changes nothing (prototypes: the active segment is inert), so
          // it plays no scare; every real switch does (Req 6.2).
          onClick={() => {
            if (id !== theme) switchTheme(id);
          }}
          data-theme-option={id}
        >
          {L.switchLabel[id]}
        </button>
      ))}
    </div>
  );
}
