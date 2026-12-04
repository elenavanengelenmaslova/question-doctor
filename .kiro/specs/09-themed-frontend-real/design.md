# Design: the real themed frontend

The design source is the three linked prototypes in `docs/kiroween/prototype/` and the rules in
`.kiro/steering/frontend-design.md`. This document says how the real app implements them on top of
what spec 08 built.

## What stays, what is replaced

| Kept from spec 08 (unchanged unless noted) | Replaced |
|---|---|
| `server/` proxy: session gate, rate limits, SigV4 signer, `/api/health`, `/api/diag` | `src/components/*` (old form, findings, repair view, switcher, sign-in panel) |
| `src/domain/types.ts`, `validation.ts` (limits), `presentation.ts` (tones) | `src/themes/themes.ts` (old copy; ids `mad-scientist`, `academic`) |
| `src/api/client.ts`, `src/state/useInspection.ts` (submit, poll, restore) | `src/themes/themes.css` (old tokens) |
| `src/auth/session.ts` (extended with sign-up), `AuthContext.tsx` | `src/App.tsx` layout |
| `server/narrator.ts`, `server/bedrockComplete.ts`, `src/themes/lexicon.ts` (already written, tested) | |

Old theme ids in `localStorage` are migrated on read: `mad-scientist` → `mad`, `academic` → `pro`.

## Architecture

```
Browser (React SPA)
  Gate ──(email/password, door = theme)──► Amplify backend auth (cookie session)
  Shell(theme) ── /api/inspections* ──► proxy ── SigV4 ──► Inspection API (unchanged)
               └─ /api/narrate ───────► proxy ── GET report (SigV4) ─► Inspection API
                                            └─ Converse ─► Bedrock Nova Pro (eu. profile)
  /api/config (public) ─► { signUp, google, narrator } feature flags
```

- The browser still holds no AWS credentials. Bedrock and the API are called only by server code.
- `/api/config` is public and returns booleans only, from server env vars `QD_SIGNUP_ENABLED`
  (default true), `QD_GOOGLE_ENABLED` (default false), `QD_NARRATOR_ENABLED` (default true). The Gate
  reads it to show or hide "Create an account" and "Sign in with Google" (Requirements 2.7, 3.1–3.2).

## Front-end structure

```
src/
  App.tsx                 AuthProvider → ThemeProvider → (Gate | Shell)
  auth/session.ts         + signUpWithPassword(email, password)
  themes/
    lexicon.ts            the dictionary (exists)
    ThemeContext.tsx      theme id, L = LEXICON[theme], switchTheme(t) (runs the scare first)
    scares/ScareOverlay.tsx   clip registry {containment: zombie-lunge, mad: scientist-lunge}
    containment.css  mad.css  pro.css   tokens + layout skins, scoped by [data-theme]
  gate/Gate.tsx           sign-in / create-account card + three doors
  shell/TopBar.tsx        brand, tagline, theme switch, user, sign out
  entry/
    useEntry.ts           2-step state, validation (domain/validation.ts), draft persistence
    EntryForm.tsx         shared markup; theme parts injected (see "Skins")
    ExamSessionPanel.tsx  presets, Other…, level Other…, localStorage `qd.examSession`
    toRequest.ts          entry + session → InspectionRequest (mapping below)
  results/
    useResultsView.ts     report → view model (verdict, key change, tiles, accordions, changes, evidence)
    useNarration.ts       POST /api/narrate after COMPLETED; original first, narrated swapped in
    Results.tsx  Hero.tsx  Overview.tsx  Findings.tsx  Fix.tsx  Evidence.tsx
  progress/Progress.tsx
```

### Skins: one component tree, three looks

The three prototypes share structure (entry → progress → results with the same tabs) but differ in
visuals. Components take every word from `L` and render theme-specific parts through a small skin
map, not three copies of the app:

| Part | Containment | Mad Scientist | Professional |
|---|---|---|---|
| Stepper | dots + dashed line | two test tubes that fill | Mantine-style stepper |
| Answer row | letter + tick | coloured vial per answer | radio/checkbox row |
| Progress visual | gas-filling jar | big rainbow flask + bubbles | spinner + bar |
| Overview tile | tile with badge | flask whose state shows the verdict (calm, bubbling, smoking) | card with light badge |
| Hero | stamped word, hazard edge | "It's alive!" with coil | green/amber/red alert |
| Background | lamp flicker, scanlines | chalk formulas, lightning, flask shelf | none |

Skins are presentational only: same props, same events, same data. Tests run every flow in all three.

### Fonts and assets

- Fonts bundled with the app via pinned `@fontsource/*` 5.3.0 packages (Creepster, Nunito, Inter:
  SIL OFL 1.1; Special Elite: Apache 2.0, as published by npm). Latin subset, woff2 only, only the
  weights the prototypes use (`src/themes/fonts.css`). Containment Lab uses system fonts, as its
  prototype does. No third-party font CDN at runtime.
- Scare clips: `public/scares/{zombie,scientist}-lunge.{webm,mp4}` (existing). Quality is parked.

## Sign-in, sign-up and Google

- `amplify.jsonc` `backend.auth.emailAndPassword`: `enabled: true`, `requireEmailVerification: true`,
  `minPasswordLength: 12`, `disableSignUp` removed. Facts from the skill
  (`backend-auth-signup-email.md`): with verification on, sign-up returns 200 with no session for new
  and existing addresses alike (no account enumeration), sends the verification email, and a sign-in
  by an unverified user is refused with 403 `EMAIL_NOT_VERIFIED` (which re-sends the link).
  `signUp.email({ ..., callbackURL })` must use a trusted origin (the app's own origins are trusted).
  The shared no-reply sender sends at most about 100 auth emails per account, region and UTC day and
  refuses reserved test domains (deployed only; the local Mailpit accepts `.example`). Roughly one
  email per address per minute: measured locally, the sign-up email does not start that window (the
  first follow-up right after it is sent), later requests inside the window answer 200 and send
  nothing.

### Verified on the local stack (task 1.2)

Measured 2026-12-04 on the local stack (image 1.2.1, `@aws-amplifygen3/backend-client-js` 1.0.0,
Node 22), config as in `amplify.jsonc` above, trusted origin `http://localhost:5174`, `callbackURL`
`http://localhost:5174/?verified=1`. SDK calls as `session.ts` makes them (`auth.signUp.email`,
`auth.signIn.email`, `auth.resendVerificationEmail({ email, callbackURL })`), in both `cookie` mode
(what the local app gets) and `token` mode (what the deployed app gets); both modes behaved the same.
Mail checked in Mailpit; addresses `qd-t12-*@questiondoctor.example`.

| Scenario | Status | Code / body shape | Session | Email sent |
|---|---|---|---|---|
| a. Sign-up, new address | 200 | `data: { user: null, session: null }`, no error | no (no `Set-Cookie`; `getSession()` null) | yes, link → app `callbackURL` |
| b. Sign-up, same address again | 200 | identical to (a) | no | no (count unchanged) |
| c. Sign-in, unverified, right password (≈2 s after sign-up) | 403 | `EMAIL_NOT_VERIFIED`, message "Email not verified" | no | **yes**, but its link's `callbackURL` is the backend's `/auth/callback/verify-email`, not the app |
| c2. Sign-in, unverified, wrong password | 401 | `INVALID_EMAIL_OR_PASSWORD` (verification state not revealed) | no | no |
| d1. Resend right after sign-up (no refused sign-in between) | 200 | `error: null` | — | yes, link → app |
| d2. Resend ×7 within 60 s of the last email | 200 each | `error: null` each | — | no (all skipped) |
| d3. Resend 63 s after the last email | 200 | `error: null` | — | yes, link → app |
| d4. Resend for an address with no account | 200 | `error: null` | — | no (no enumeration) |
| e. Sign-up, 10-character password | 400 | `PASSWORD_TOO_SHORT`, "Password too short" | no | no; no account created |
| e2. Sign-up, `callbackURL` on an untrusted origin | 403 | `INVALID_CALLBACK_URL` | no | no; no account created |
| f. Open the sign-up link | 302 | one hop, `Location: http://localhost:5174/?verified=1`; no `Set-Cookie`, no `amplifygen3_code` | **no** (`/auth/get-session` → no session) | — |
| g. Sign-in after verification | 200 | `getSession().user.emailVerified === true` | yes | no |
| Rate limit (≈11 email requests for one address in ≈15 s) | 200 | `over_request_rate_limit` **not reproduced** locally | — | — |
| Sign-up closed (`disableSignUp: true`) | — | **unverified here** (skill: 400 `EMAIL_PASSWORD_SIGN_UP_DISABLED`) | — | — |

Not run: the sign-up-closed case, because applying a config change means re-running `local run`
against the running stack, which would restart the backend and move the trusted dev-server port
that task 1.3 needs. The 429 code and the deployed sender's refusal of `.example` addresses are
from the skill only, unverified. All test users and their Mailpit messages were deleted afterwards.

Consequences for the UI (applied in the `session.ts` and Gate bullets below): the verified return never signs in, so the Gate always
offers "Email confirmed — sign in"; the link the backend sends on a refused sign-in does not come
back to the app, so the Gate's own resend (after 60 s) is what returns the user to the app.
- The demo account is already `EmailVerified: true` on preview (checked 2026-12-04 with
  `aws amplifygen3 backend user get`), so switching verification on does not lock it out.
- `session.ts` adds:
  - `signUpWithPassword(email, password, callbackURL)` → `auth.signUp.email({ email, password, name, callbackURL })`
    (`name` = the address's local part; `callbackURL` = `${origin}/?verified=1`)
  - `resendVerification(email, callbackURL)` → `auth.resendVerificationEmail(...)`
  - error mapping: `EMAIL_NOT_VERIFIED` ("Your email is not verified yet. We sent the link again."),
    `EMAIL_PASSWORD_SIGN_UP_DISABLED`, `PASSWORD_TOO_SHORT`, `INVALID_CALLBACK_URL` (a bug, generic
    message), `over_request_rate_limit` ("Too many tries. Wait a minute."). Measured codes and the
    ones still unverified: see "Verified on the local stack (task 1.2)" above.
- Gate card: a two-way switch "Sign in / Create an account".
  - Create mode: email, password, confirm, the 12-character rule, "We'll email you a link to confirm
    your address (from a no-reply sender, can take a minute)". A door click stores the door as
    `qd.theme` and signs up; the card then shows "Check your email — <address>" with "Resend the link"
    (disabled for 60 s) and "Back to sign in". No exam screen.
  - Verified return (`?verified=1`): the backend makes **no** session (measured, task 1.2), so the app
    shows "Email confirmed — sign in" with the email filled in (kept as `qd.pendingEmail` in
    `localStorage` at sign-up) and the door signs in, in `qd.theme`. If a session does exist
    (`getSession()` returns one), open the exam screen directly.
  - Unverified sign-in (403 `EMAIL_NOT_VERIFIED`): the backend re-sends a link itself, but that link
    ends on the backend's own confirmation page, not the app (`signIn.email` takes no `callbackURL`).
    The Gate says "Your email is not verified yet. We sent the link again." and offers "Resend the
    link" (disabled for 60 s); a resend after the window carries the app's `callbackURL`.
- Proxy (`server/auth.ts`): `getUser()` result is accepted only if `user.emailVerified === true`
  (`emailVerified?: boolean` in the `@aws-amplifygen3/auth-js` 1.0.0 type declarations; absent
  counts as unverified); otherwise 401. Defence in depth: the backend should not
  give an unverified user a session at all.
- Judges account: created on preview with
  `aws amplifygen3 backend user create --env preview --email judges@questiondoctor.example --email-verified`,
  password generated (`openssl rand -base64 24`) and piped on stdin, saved to
  `~/.questiondoctor/judges-credentials` (chmod 600). Script: `frontend/scripts/create-judges-account.sh`
  (idempotent: refuses if the account exists; never prints the password). Owner's go-ahead first.
- Google: `socialProviders.google` is added only when the owner has the OAuth client; the secret is a
  BACKEND secret (`aws amplifygen3 var set GOOGLE_CLIENT_SECRET --secret --scope BACKEND`). The button
  shows when `/api/config` says `google: true`. After the redirect the app opens in the stored theme.
- 401 from the proxy: the draft (`qd.draft`: stem, options, format, extras) is already in
  `localStorage`; the app shows the Gate and restores the draft after sign-in.

## Request mapping (`toRequest.ts`)

| UI | `POST /v1/inspections` field |
|---|---|
| question | `stem` (trimmed) |
| answers | `options[]` with ids `a`… in order, `isCorrect`, optional `explanation` |
| Single / Multiple answer | `format`: `SINGLE_ANSWER` / `MULTIPLE_ANSWER` |
| exam preset or Other | `examContext.examName`, `examContext.examCode` |
| level | `examContext.targetDifficulty` (FOUNDATIONAL…EXPERT) |
| level Other… text | appended to `examContext.styleGuidelines` as `Target level: <text>.` |
| style guidelines | `examContext.styleGuidelines` |
| learning objective | `examContext.objective` |
| reference notes | `referenceChunks[]` `{ chunkId: "note-1"…, text }` |

Nothing theme-related is ever added to the request (steering rule).

## Narrator endpoint

`POST /api/narrate` `{ inspectionId, theme: "containment" | "mad" }` → `{ theme, items, fellBack }`.

1. Session gate (401) and a per-user limit `QD_NARRATES_PER_USER_PER_HOUR` (default 30) → 429.
2. 404 if the id is malformed; the server GETs the report from the API with SigV4 (same as the proxy);
   anything but COMPLETED → 409 with "not ready".
3. Cache key `${inspectionId}:${theme}`, in-memory LRU of 200 entries per instance.
4. `explanationItems(report)` → `narrate(theme, items, bedrockComplete(...))`; the browser never
   sends text. Per-item validation (length, option letters, no other-theme words) → fallback.
5. Logs: route, status, latency, item count, fallback count. Never text.
6. `QD_NARRATOR_ENABLED=false` → 503 `{ error }`; the UI keeps the original wording with a note.

Client: results render at once in the original wording; `useNarration` calls the endpoint for the
current theme (not for Professional), shows "narrating…" in the narrator bar, and swaps texts in by
item id. Switching theme uses the cache (instant on the second visit).

Open check C1: the Amplify Node.js route's maximum request duration. The narration of one report took
one Nova Pro call; if the route limit is shorter than the call, split the items into two calls.

### C1 result (task 5.4)

- **Limit: 60 s** per server request on Amplify Gen 3 (Next.js middleware: about 10 s, not used
  here: `/api` is a plain Node server). Past it the caller gets a `502` at about 60 s and the server
  code keeps running. Source: the `aws-amplify` skill, `references/troubleshooting-runtime.md`,
  "Timeout Issues" and "Deployment Limits" ("Function timeout | 60 seconds"); the same section
  shows the CDN in front answering at about 60,000 ms, so nothing in front cuts earlier. The public
  AWS Amplify user guide pages fetched on 2026-12-04 did not state a Gen 3 number.
- **Nova Pro latency: not measured.** No timing is recorded in the repo: `scripts/narrate-sample.mts`
  prints its timings to the console only, and neither `docs/kiroween/after-deploy-report.md` nor
  `docs/articles/implementation-notes.md` (line 125 gives configured limits, not measurements) nor
  spec 08 holds one. To measure, with the owner's approval (2 real Nova Pro calls, one per voice,
  60 s client bound so the true duration shows):
  `cd frontend && npx tsx scripts/narrate-sample.mts` (it also rewrites
  `docs/kiroween/prototype/live-narration.js`). Cost **estimated** well under USD 0.05 (two calls of
  a few thousand input tokens and at most 4,000 output tokens each; check the current Nova Pro EU
  price). After the next deploy, the proxy's content-free access log line (`msg: "proxy"`, `ms`)
  for one real narration gives the end-to-end figure (one model call, same cost class).
- **Budget (configured, not measured):** session check + report GET (`QD_UPSTREAM_TIMEOUT_MS`,
  15 s) + one model call with at most one retry (`QD_NARRATOR_TIMEOUT_MS`, 25 s, the retry inside
  it) = 40 s worst case for the two bounded steps, 20 s under the limit.
- **Decision: one route, no split.** The worst case fits with margin whatever the model's real
  latency is, because a slow call is cut at 25 s and answered with the original wording.
  `server/config.ts` adds `NARRATE_ROUTE_BUDGET_MS` = 50 s: the narrator timeout is lowered so that
  report GET + model call never exceed it (never below 5 s), so a mistyped variable cannot push the
  route past 60 s. The browser waits `NARRATION_CLIENT_TIMEOUT_MS` = 55 s (`src/api/narrate.ts`):
  longer than the server's bound, shorter than the platform cut-off; past it the UI keeps the
  original wording ("unavailable"). If the measurement later shows most calls near 25 s, split the
  items into two calls then.

### IAM for the narrator

`frontend/scripts/amplify-role.sh` adds to the environment role (the identity the `/api` server
runs as), following the memory `questiondoctor-bedrock-inference-profile-iam`:

```json
{"Sid": "NarratorNovaPro", "Effect": "Allow", "Action": "bedrock:InvokeModel",
 "Resource": ["arn:aws:bedrock:*::foundation-model/amazon.nova-pro-v1*",
              "arn:aws:bedrock:*:${ACCOUNT}:inference-profile/eu.amazon.nova-pro-v1*"]}
```

Scoped to one model family and this account; the region wildcard is required because the `eu.`
profile routes to several EU regions. This changes a live IAM role: the owner confirms before it runs.

## Scares and theme switching

- `switchTheme(t)`: if `t` is `pro` or reduced motion → apply at once. Otherwise play the clip of `t`
  and apply the theme while the screen is dark (zombie: during the final fade; scientist: under the
  lightning flash). Same timings as the prototypes; skip by click/Esc.
- Wait for `canplay` (max 1.5 s) before showing a clip; `play()` errors are caught and the scare ends
  cleanly.
- The Gate's door click: sign in or sign up first; only on success run `switchTheme(door)`.

## Abuse and cost (Requirement 5)

Per-user and per-instance start limits stay (spec 08). Email verification keeps throwaway accounts
out. An overall usage limit is deferred by the owner and will get its own spec; no new data store is
added here. Because all judges share one account, the per-user limit (5 starts per hour) applies to
the judges together; that is an input for the deferred limits work.

## Testing

| Layer | What |
|---|---|
| Vitest | lexicon rules (exists), narrator (exists), `toRequest` mapping, `useEntry` validation, `useResultsView` on the real stored report, session error mapping incl. sign-up codes, `/api/narrate` route (gate, 404, 409, cache hit, disabled) |
| Playwright integration (real proxy + mock upstream + mock narrator) | Gate sign-in and sign-up per door; empty-field errors; theme switch plays the clip (time advances) and Professional shows none; entry → progress → results in each theme; no other-theme words on rendered screens; 401 → Gate → draft restored; narrator failure → original wording |
| Deployed (preview) | demo and judges sign-in; sign-up of a fresh mock address shows "Check your email" and that account gets no session and 401 on `/api` (asked first, deleted after); one real inspection; narration in both voices; theme switching |

The prototype checks (`scripts/check-prototypes.mts`, `check-theme-switching.mts`) become the model for
the integration tests; the prototypes stay as the design reference.
