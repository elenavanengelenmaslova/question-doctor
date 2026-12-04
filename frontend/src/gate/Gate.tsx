import { useEffect, useId, useRef, useState, type FormEvent, type RefObject } from "react";
import { fetchAppConfig, useAppConfig, type AppConfig } from "../api/config";
import { useAuth } from "../auth/AuthContext";
import { pendingEmail } from "../auth/session";
import { storeTheme, useTheme } from "../themes/ThemeContext";
import { AUTH_MESSAGES, GATE_TEXT as T, fill } from "../themes/lexicon";
import { DOORS, doorName, type DoorId } from "./doors";
import { useCooldown } from "./useCooldown";
import { validateGate, type GateErrors, type GateField, type GateMode } from "./validateGate";
import "./gate.css";

type Message = { tone: "error" | "info"; text: string } | null;

/**
 * The sign-in screen (Req 1, 2.1–2.7, 2.10): one card with email and password, an optional
 * "Create an account" switch (only when /api/config says sign-up is on), and three doors that are
 * the form's submit buttons. The door clicked picks the theme; it is applied only after a
 * successful sign-in. Sign-up never signs in: it shows "Check your email" with a resend that waits
 * 60 s between emails.
 *
 * The Gate looks the same whatever theme was used last (it comes before the choice), so its words
 * come from the shared GATE_TEXT and the plain AUTH_MESSAGES.
 */
export function Gate({
  verifiedReturn = false,
  sessionEnded = false,
  initialEmail = "",
  loadConfig = fetchAppConfig,
}: {
  /** The page was opened from the verification link (`?verified=1`) and there is no session. */
  verifiedReturn?: boolean;
  /** The app returned here because the proxy refused the session (401), not because the user signed out. */
  sessionEnded?: boolean;
  /** Pre-fills the email, e.g. the address of the session that just ended. */
  initialEmail?: string;
  /** Reads /api/config; must be a stable function (module level). */
  loadConfig?: () => Promise<AppConfig>;
}) {
  const auth = useAuth();
  const { switchTheme } = useTheme();
  const config = useAppConfig(loadConfig);
  const signUpOffered = config?.signUp === true;
  // Hidden while loading and on the fail-closed fallback: never a button that cannot work (Req 3.1).
  const googleOffered = config?.google === true;

  const [view, setView] = useState<"form" | "checkEmail">("form");
  const [mode, setMode] = useState<GateMode>("signIn");
  const [email, setEmail] = useState(() =>
    verifiedReturn ? (pendingEmail.read() ?? initialEmail) : initialEmail,
  );
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<GateErrors>({});
  const [message, setMessage] = useState<Message>(() =>
    verifiedReturn
      ? { tone: "info", text: T.verifiedReturn }
      : sessionEnded
        ? { tone: "info", text: T.sessionExpired }
        : null,
  );
  const [busy, setBusy] = useState(false);
  const [offerResend, setOfferResend] = useState(false);
  const [checkAddress, setCheckAddress] = useState("");
  const [resent, setResent] = useState(false);
  const cooldown = useCooldown();

  const chosenDoor = useRef<DoorId | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const checkHeading = useRef<HTMLHeadingElement>(null);
  const id = useId();

  // "Check your email" replaces the form: move focus to its heading so it is announced.
  useEffect(() => {
    if (view === "checkEmail") checkHeading.current?.focus();
  }, [view]);

  // If sign-up turns out to be off, never stay in the create-account mode.
  const activeMode: GateMode = signUpOffered ? mode : "signIn";

  function switchMode(next: GateMode) {
    setMode(next);
    setErrors({});
    setMessage(null);
    setOfferResend(false);
    setConfirm("");
  }

  function focusFirst(errs: GateErrors) {
    const first = (["email", "password", "confirm"] as const).find((f: GateField) => errs[f]);
    const input = { email: emailRef, password: passwordRef, confirm: confirmRef }[first ?? "email"];
    if (first) input.current?.focus();
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    // Implicit submission (Enter in a field) clicks the first door: Containment Lab.
    const door = chosenDoor.current ?? DOORS[0]!;
    chosenDoor.current = null;
    if (busy) return;

    const errs = validateGate(activeMode, { email, password, confirm });
    if (Object.keys(errs).length) {
      setErrors(errs);
      setMessage({ tone: "error", text: T.errSummary });
      focusFirst(errs);
      return;
    }
    const address = email.trim();
    setErrors({});
    setMessage(null);
    setOfferResend(false);
    setBusy(true);

    if (activeMode === "signIn") {
      const r = await auth.signInWithPassword(address, password);
      if (r.ok) {
        switchTheme(door);
        return; // the app replaces the Gate with the exam screen
      }
      setBusy(false);
      // Never leave a typed password in the DOM after a failed attempt (screenshots, snapshots).
      setPassword("");
      setMessage({ tone: "error", text: AUTH_MESSAGES[r.kind] });
      if (r.kind === "notVerified") {
        // The backend re-sent a link itself; ours (with the app's return address) waits a minute.
        setOfferResend(true);
        setResent(false);
        cooldown.start();
      }
      return;
    }

    // Remembered, not applied: the theme opens after the verified sign-in (or the next visit).
    storeTheme(door);
    const r = await auth.signUpWithPassword(address, password);
    setBusy(false);
    setPassword("");
    setConfirm("");
    if (r.ok) {
      // The same answer for a new and an existing address (no account enumeration).
      setCheckAddress(address);
      setResent(false);
      setView("checkEmail");
      cooldown.start();
      return;
    }
    if (r.kind === "passwordTooShort") {
      const fieldErrs = { password: AUTH_MESSAGES.passwordTooShort };
      setErrors(fieldErrs);
      focusFirst(fieldErrs);
    } else {
      setMessage({ tone: "error", text: AUTH_MESSAGES[r.kind] });
    }
  }

  /**
   * Google sign-in (Req 3). No door is clicked, so no theme is chosen here: after Google returns,
   * the app opens in the last chosen theme (default Containment Lab). On success the browser is
   * leaving for Google, so the Gate stays busy; on failure it says why in plain words.
   */
  async function signInWithGoogle() {
    if (busy) return;
    setErrors({});
    setMessage(null);
    setOfferResend(false);
    setResent(false);
    setBusy(true);
    const r = await auth.signInWithGoogle();
    if (r.ok) return;
    setBusy(false);
    setMessage({ tone: "error", text: AUTH_MESSAGES[r.kind] });
  }

  async function resend(address: string) {
    if (busy || cooldown.remaining > 0) return;
    setBusy(true);
    setResent(false);
    const r = await auth.resendVerification(address);
    setBusy(false);
    if (r.ok) {
      setResent(true);
      setMessage(null);
      cooldown.start();
    } else {
      setMessage({ tone: "error", text: AUTH_MESSAGES[r.kind] });
      if (r.kind === "rateLimited") cooldown.start();
    }
  }

  function backToSignIn() {
    setView("form");
    setMode("signIn");
    setEmail(checkAddress);
    setErrors({});
    setMessage(null);
    setResent(false);
    setOfferResend(false);
  }

  const resendLabel = cooldown.remaining > 0 ? fill(T.resendIn, { seconds: cooldown.remaining }) : T.resend;
  const resendWaiting = busy || cooldown.remaining > 0;

  const messageView = message && (
    <p
      className={message.tone === "error" ? "gate-err" : "gate-info"}
      role={message.tone === "error" ? "alert" : "status"}
      data-testid="gate-message"
    >
      {message.text}
    </p>
  );

  const resendButton = (address: string) => (
    <button
      type="button"
      className="gate-btn"
      aria-disabled={resendWaiting}
      onClick={() => void resend(address)}
      data-testid="gate-resend"
    >
      {resendLabel}
    </button>
  );

  return (
    <main className="gate" aria-labelledby={`${id}-title`}>
      <h1 id={`${id}-title`}>{T.title}</h1>
      <p className="gate-sub">{T.lede}</p>

      {view === "checkEmail" ? (
        <section className="gate-card" aria-labelledby={`${id}-check`} data-testid="gate-check-email">
          <h2 id={`${id}-check`} ref={checkHeading} tabIndex={-1}>
            {T.checkTitle}
          </h2>
          <p data-testid="gate-check-address">{fill(T.checkBody, { email: checkAddress })}</p>
          <p className="gate-note">{T.emailNote}</p>
          <div className="gate-actions">
            {resendButton(checkAddress)}
            <button type="button" className="gate-btn gate-btn-plain" onClick={backToSignIn}>
              {T.backToSignIn}
            </button>
          </div>
          {resent && (
            <p className="gate-info" role="status">
              {T.resent}
            </p>
          )}
          {messageView}
        </section>
      ) : (
        <form className="gate-card" onSubmit={(e) => void submit(e)} noValidate aria-busy={busy}>
          {signUpOffered && (
            <fieldset className="gate-mode">
              <legend className="sr-only">{T.modeLabel}</legend>
              {(["signIn", "signUp"] as const).map((m) => (
                <label key={m} className={activeMode === m ? "on" : undefined}>
                  <input
                    type="radio"
                    name={`${id}-mode`}
                    value={m}
                    checked={activeMode === m}
                    onChange={() => switchMode(m)}
                  />
                  {m === "signIn" ? T.modeSignIn : T.modeSignUp}
                </label>
              ))}
            </fieldset>
          )}

          <div className={activeMode === "signUp" ? "gate-fields three" : "gate-fields"}>
            <Field
              id={`${id}-email`}
              label={T.emailLabel}
              type="email"
              autoComplete="email"
              value={email}
              onChange={setEmail}
              error={errors.email}
              inputRef={emailRef}
            />
            <Field
              id={`${id}-password`}
              label={T.passwordLabel}
              type="password"
              autoComplete={activeMode === "signUp" ? "new-password" : "current-password"}
              value={password}
              onChange={setPassword}
              error={errors.password}
              hint={activeMode === "signUp" ? T.passwordRule : undefined}
              inputRef={passwordRef}
            />
            {activeMode === "signUp" && (
              <Field
                id={`${id}-confirm`}
                label={T.confirmLabel}
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={setConfirm}
                error={errors.confirm}
                inputRef={confirmRef}
              />
            )}
          </div>

          {activeMode === "signUp" && <p className="gate-note">{T.emailNote}</p>}
          <p className="gate-how">{activeMode === "signUp" ? T.howSignUp : T.howSignIn}</p>

          <div className="gate-doors">
            {DOORS.map((door, i) => (
              <button
                key={door}
                type="submit"
                className={`door d${i + 1}`}
                aria-label={fill(activeMode === "signUp" ? T.doorSignUp : T.doorSignIn, {
                  theme: doorName(door),
                })}
                aria-disabled={busy}
                onClick={() => {
                  chosenDoor.current = door;
                }}
                data-door={door}
              >
                <span className="frame" aria-hidden="true">
                  <span className="opening-bg" />
                  <span className="leaf">
                    {door === "containment" && (
                      <>
                        <span className="win">
                          <span className="eyes" />
                        </span>
                        <span className="scratch" />
                        <span className="handle" />
                        <span className="stencil">{T.doorStencil}</span>
                      </>
                    )}
                  </span>
                </span>
                <span className="label" aria-hidden="true">
                  {doorName(door)}
                </span>
              </button>
            ))}
          </div>

          {busy && (
            <p className="gate-info" role="status">
              {T.busy}
            </p>
          )}
          {messageView}
          {offerResend && <div className="gate-actions">{resendButton(email.trim())}</div>}
          {resent && (
            <p className="gate-info" role="status">
              {T.resent}
            </p>
          )}

          <div className="gate-alt">
            {googleOffered && (
              <button
                type="button"
                className="gate-btn gate-btn-plain"
                aria-disabled={busy}
                onClick={() => void signInWithGoogle()}
                data-testid="gate-google"
              >
                {T.google}
              </button>
            )}
            <span>{T.judgesHint}</span>
          </div>
        </form>
      )}
    </main>
  );
}

function Field({
  id,
  label,
  type,
  autoComplete,
  value,
  onChange,
  error,
  hint,
  inputRef,
}: {
  id: string;
  label: string;
  type: "email" | "password";
  autoComplete: string;
  value: string;
  onChange: (v: string) => void;
  error?: string | undefined;
  hint?: string | undefined;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(" ") || undefined;
  return (
    <div className="gate-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        ref={inputRef}
        type={type}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        required
      />
      {hint && (
        <p id={hintId} className="gate-hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="gate-field-err">
          {error}
        </p>
      )}
    </div>
  );
}
