import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  defaultAuth,
  googleCallbackURL,
  pendingEmail,
  verifiedCallbackURL,
  type AuthResult,
  type AuthService,
  type SignedInUser,
} from "./session";

/** Why the last session ended, when the app (not the user) ended it. */
export interface SessionEnd {
  reason: "expired";
  /** The address of the user whose session ended, to pre-fill the Gate. */
  email?: string;
}

interface AuthValue {
  status: "checking" | "signed-out" | "signed-in";
  user: SignedInUser | null;
  backendAvailable: boolean;
  /** Set when the proxy refused the session (401) and the app returned to the Gate; cleared on sign-in or sign-out. */
  ended: SessionEnd | null;
  signInWithPassword: (email: string, password: string) => Promise<AuthResult>;
  /** Creates the account; never signs in. On success the address is kept as `qd.pendingEmail`. */
  signUpWithPassword: (email: string, password: string) => Promise<AuthResult>;
  resendVerification: (email: string) => Promise<AuthResult>;
  signInWithGoogle: () => Promise<AuthResult>;
  signOut: () => Promise<void>;
  /**
   * The proxy answered 401 while signed in: the session expired or is no longer accepted. Shows the
   * Gate at once and drops the stale local session. Idempotent: a second 401 (another request in
   * flight) while already signed out does nothing.
   */
  sessionExpired: () => Promise<void>;
  /** Re-reads the session. */
  refresh: () => Promise<void>;
}

const Ctx = createContext<AuthValue | null>(null);

export function AuthProvider({
  children,
  service = defaultAuth,
}: {
  children: ReactNode;
  service?: AuthService;
}) {
  const [user, setUser] = useState<SignedInUser | null>(null);
  const [status, setStatus] = useState<AuthValue["status"]>("checking");
  const [ended, setEnded] = useState<SessionEnd | null>(null);
  const statusRef = useRef(status);
  const userRef = useRef(user);
  useEffect(() => {
    statusRef.current = status;
    userRef.current = user;
  }, [status, user]);

  const refresh = useCallback(async () => {
    try {
      const u = await service.current();
      setUser(u);
      setStatus(u ? "signed-in" : "signed-out");
    } catch {
      setUser(null);
      setStatus("signed-out");
    }
  }, [service]);

  // Read the session once on mount; the state update happens after the async read resolves.
  useEffect(() => {
    let cancelled = false;
    service
      .current()
      .then((u) => {
        if (cancelled) return;
        setUser(u);
        setStatus(u ? "signed-in" : "signed-out");
      })
      .catch(() => {
        if (!cancelled) setStatus("signed-out");
      });
    return () => {
      cancelled = true;
    };
  }, [service]);

  const sessionExpired = useCallback(async () => {
    if (statusRef.current !== "signed-in") return;
    const email = userRef.current?.email;
    statusRef.current = "signed-out";
    setEnded(email ? { reason: "expired", email } : { reason: "expired" });
    setUser(null);
    setStatus("signed-out");
    // The proxy no longer accepts the session; drop what is left of it locally, so a reload shows
    // the Gate too. A failure here changes nothing for the user: they are already on the Gate.
    try {
      await service.signOut();
    } catch {
      /* already signed out as far as the app is concerned */
    }
  }, [service]);

  const value = useMemo<AuthValue>(
    () => ({
      status,
      user,
      ended,
      backendAvailable: service.backendAvailable,
      refresh,
      sessionExpired,
      signInWithPassword: async (email, password) => {
        const r = await service.signInWithPassword(email, password);
        if (r.ok) {
          pendingEmail.clear();
          setEnded(null);
          await refresh();
        }
        return r;
      },
      signUpWithPassword: async (email, password) => {
        const r = await service.signUpWithPassword(email, password, verifiedCallbackURL());
        if (r.ok) pendingEmail.save(email);
        return r;
      },
      resendVerification: (email) => service.resendVerification(email, verifiedCallbackURL()),
      signInWithGoogle: () => service.signInWithGoogle(googleCallbackURL()),
      signOut: async () => {
        setEnded(null);
        await service.signOut();
        await refresh();
      },
    }),
    [status, user, ended, service, refresh, sessionExpired],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth must be used inside AuthProvider");
  return v;
}
