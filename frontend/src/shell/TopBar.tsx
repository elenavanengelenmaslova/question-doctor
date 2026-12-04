import type { SignedInUser } from "../auth/session";
import { BrandMark } from "../components/BrandMark";
import { ThemeSwitcher } from "../components/ThemeSwitcher";
import { useTheme } from "../themes/ThemeContext";

/**
 * The exam screen's top bar (Req 4.1; prototypes: brand, tagline, theme switch, "email · sign out").
 * Every word comes from the lexicon. A long address is cut visually only: the element keeps the
 * full address as its text (read in full by screen readers) and as its tooltip.
 */
export function TopBar({ user, onSignOut }: { user: SignedInUser | null; onSignOut: () => void }) {
  const { theme, L } = useTheme();
  const shown = user?.email ?? user?.name;
  return (
    <header className="app-header">
      <div className="brand">
        <BrandMark theme={theme} />
        <div>
          <h1>{L.appName}</h1>
          {L.tagline && <p className="muted">{L.tagline}</p>}
        </div>
      </div>
      <div className="header-tools">
        <ThemeSwitcher />
        {user && (
          <span className="who">
            {shown && (
              <>
                <span className="sr-only">{L.signedInAs} </span>
                <span className="who-email muted" data-testid="signed-in-as" title={shown}>
                  {shown}
                </span>
                <span className="muted" aria-hidden="true">
                  ·
                </span>
              </>
            )}
            <button type="button" className="button-small" onClick={onSignOut} data-testid="sign-out">
              {L.signOut}
            </button>
          </span>
        )}
      </div>
    </header>
  );
}
