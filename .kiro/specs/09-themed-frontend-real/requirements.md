# Requirements: the real themed frontend (sign-in, sign-up, three themes, narrator)

## Introduction

Spec 08 delivered a working frontend on the Amplify Gen 3 preview (auth gate, `/api` SigV4 proxy,
one inspection workflow, deployed tests). The owner rejected its look; the approved design is the
three linked prototypes in `docs/kiroween/prototype/` and the rules in
`.kiro/steering/frontend-design.md`. This spec turns that design into the real app on the real
backend, with real sign-in and sign-up.

Deadline: 2026-12-04 23:00 Amsterdam (Kiroween, no extensions). The Kotlin backend and its API
contract are not changed (owner decision 2026-12-03).

Owner decisions (2026-12-04):
- Self sign-up requires email verification. An unverified account cannot sign in or start an inspection.
  (Rejected: sign-up with any made-up address and no verification, because it is not secure.)
- Judges get a ready-made account with a mock address, created by the owner's side with the email
  marked verified, so they never need an inbox. Its password goes only into the private judging notes.
- The existing demo account (`demo@questiondoctor.example`, already verified) stays for tests and
  recordings.
- A limit on how much people can try is needed, but later (deferred, see Requirement 5).
- Google sign-in comes later. The owner creates the Google OAuth client; until then the app works
  without it (moved here from spec 08 task 2.8).
- Clip smoothness of the scares is parked (not in this spec).

## Glossary

- **Gate**: the sign-in screen "Who will examine your question tonight?" with email, password and three
  doors. A door is the submit button and picks the theme.
- **Theme**: Containment Lab (`containment`), Mad Scientist (`mad`) or Professional (`pro`). One app,
  three layouts, one state.
- **Scare**: the theme's full-screen clip (zombie, scientist). Professional has none.
- **Lexicon**: `frontend/src/themes/lexicon.ts`, the per-theme dictionary of every UI word.
- **Narrator**: the `/api` server step that rewrites feedback texts in the theme's voice (Bedrock Nova Pro).
- **Mock email**: an address on a reserved test domain (`.example`) that receives no mail; used only for
  accounts created ready-verified (judges, demo, test users), never for self sign-up.
- **Judges account**: `judges@questiondoctor.example`, created with the email marked verified.

## Requirement 1: Sign-in gate

**User story:** As a judge, I want to sign in and choose who examines my question in one click.

1. THE Gate SHALL show email and password fields and three doors (Containment Lab, Mad Scientist, Professional).
2. WHEN a door is clicked with both fields filled, THE app SHALL sign in with email/password and, on success, open the exam screen in that door's theme in the same click.
3. WHEN a door is clicked with a field empty, THE Gate SHALL say which field is missing and SHALL NOT call the auth backend.
4. WHEN sign-in fails, THE Gate SHALL show the auth backend's reason in plain words (wrong email or password, service unreachable) and keep the typed email.
5. WHEN a signed-in user opens the app, THE app SHALL skip the Gate and open the exam screen in the user's last theme.
6. THE doors SHALL be keyboard operable, have accessible names that include the theme, and show a visible focus ring.

## Requirement 2: Sign-up with email verification

**User story:** As a visitor, I want to create my own account with my real email address, so I can try the app; as the owner, I want every self-created account to prove its email.

1. THE Gate SHALL offer "Create an account" next to sign-in, on the same card, with email, password and password confirmation; the doors SHALL be the submit buttons here too (the chosen door is remembered as the theme).
2. THE auth backend SHALL require email verification (`requireEmailVerification: true`), with sign-up on (`disableSignUp` removed) and `minPasswordLength` 12, in `amplify.jsonc`.
3. WHEN sign-up succeeds, THE Gate SHALL show "Check your email" with the address, SHALL NOT open the exam screen, and SHALL offer "Resend the link" (no more than once a minute).
4. THE verification link SHALL return to the app's own origin; WHEN the user arrives verified, THE app SHALL open the exam screen (signing in if the backend does not do so itself) in the remembered theme.
5. WHEN an unverified account tries to sign in, THE Gate SHALL say the email is not verified yet and offer to resend the link, and SHALL NOT open the exam screen.
6. WHEN the address already has an account, THE Gate SHALL give the same "Check your email" answer as for a new one (the backend does not reveal which addresses have accounts when verification is on).
7. THE password SHALL follow the backend rule (minimum 12 characters) and the Gate SHALL say the rule before submit.
8. THE proxy SHALL treat an unverified session as signed out (401) for every `/api` route except `/api/config` and `/api/health`.
9. IF sign-up is switched off in `amplify.jsonc`, THEN THE Gate SHALL hide "Create an account" and SHALL show the backend's "sign-up closed" reason if it is still called.
10. THE Gate SHALL say that verification emails come from a no-reply address and may take a minute; THE design SHALL note the shared sender's limits (about 100 auth emails per account, region and day; reserved test domains are refused).

## Requirement 2a: Judges account

**User story:** As a judge, I want working credentials without creating an account or reading email.

1. THE judges account `judges@questiondoctor.example` SHALL exist on each environment the judges use, created with `aws amplifygen3 backend user create --email-verified` and a generated password read from a file or stdin, never typed into a command line or committed.
2. THE password SHALL be stored only in `~/.questiondoctor/judges-credentials` (mode 600) and in the private judging notes of the submission; it SHALL NOT appear in the repository, logs, screenshots or recordings.
3. THE judges account SHALL be separate from the demo account used by tests and recordings, so either password can be rotated without breaking the other.
4. THE Gate SHALL NOT pre-fill or print the judges' credentials.
5. THE agent SHALL get the owner's go-ahead before creating the account on a deployed environment, and before any create or edit in `production`.

## Requirement 2b: Demo account

1. THE demo account SHALL keep working (it is already email-verified) and its password SHALL stay out of the repository.

## Requirement 3: Google sign-in (later)

1. WHILE Google is not configured for an environment, THE Gate SHALL NOT show a working Google button (hidden, or disabled with "coming soon").
2. WHEN the owner adds the Google OAuth client (`socialProviders.google` with `clientSecret: ${env:GOOGLE_CLIENT_SECRET}` as a BACKEND secret) and deploys, THE Gate SHALL show "Sign in with Google" without a code change (config flag only).
3. WHEN Google sign-in completes, THE user SHALL land on the exam screen in the last chosen theme (default Containment Lab).

## Requirement 4: Session and sign-out

1. THE top bar SHALL show the signed-in email and "sign out"; sign-out SHALL end the session and return to the Gate.
2. WHEN the proxy answers 401, THE app SHALL return to the Gate, keep the user's unsent question in the browser, and restore it after sign-in.
3. THE browser SHALL hold no AWS credentials; the session is the Amplify cookie only (unchanged from spec 08).

## Requirement 5: Cost and abuse protection

1. THE proxy SHALL keep the per-user start limit (default 5 inspections per hour) and the per-instance cap, and SHALL answer 429 with a themed but clear message.
2. THE proxy SHALL reject requests over the backend's size limits before calling the API.
3. THE backend kill switch `AI_REVIEW_ENABLED` and API Gateway throttling SHALL remain the hard limits; the app SHALL show "feature unavailable" when the API reports it.
4. THE proxy and narrator SHALL log no question, option, guideline, reference or narration text (method, route, status, latency, counts only).
5. DEFERRED (owner, 2026-12-04): a limit on how much people can try overall (for example a daily cap across all users, per-account quotas, or a budget alarm). Not built in this spec; to be specified later. Note for that work: all judges share one account, so a per-user limit also limits the judges together.

## Requirement 6: Themes, layouts and scares

1. THE app SHALL render three distinct layouts matching the approved prototypes: Containment Lab (`containment-flow.html`), Mad Scientist (`mad-scientist-flow.html`), Professional (`pro-mockup.html`).
2. WHEN the theme is chosen at the Gate or switched in the top bar, THE new theme's scare SHALL play every time, the theme SHALL apply while the screen is dark, and Professional SHALL show no scare.
3. THE scare SHALL be skippable by click and Esc, SHALL NOT play under `prefers-reduced-motion`, and SHALL wait (at most 1.5 s) until its clip can play.
4. WHEN the theme changes, THE app SHALL keep the question being entered, the exam session and any shown result, and SHALL NOT call the inspection API.
5. THE chosen theme SHALL persist in the browser and SHALL be restored on the next visit.
6. THE app SHALL meet WCAG AA text contrast in every theme and work at 390 px wide (no horizontal scroll).

## Requirement 7: Theme jargon (lexicon)

1. EVERY UI string SHALL come from `src/themes/lexicon.ts`; no theme string SHALL be hard-coded in a component.
2. A theme SHALL NOT use another theme's signature words; Professional SHALL use none (checked by `tests/lexicon.test.ts` and by a browser check of the rendered screens).
3. THE question, its options, option explanations and the corrected question SHALL never be themed.
4. THE backend's own value (REPAIRED, FAIL, …) SHALL be shown next to every themed verdict or badge word.

## Requirement 8: Question entry and exam session

1. THE entry SHALL have two steps: (1) question and format (Single answer / Multiple answer); (2) 2–10 answers with the correct ones ticked, optional explanation per answer, and a collapsed extra for learning objective and reference notes.
2. THE app SHALL validate with the backend's limits (stem 1–4000 chars, 2–10 options, exactly one key for single, two or more for multiple, chunk text ≤ 20000) and SHALL NOT send an invalid request.
3. THE exam session SHALL be set once (right panel; bottom sheet on phones) and kept in the browser: preset dropdown that fills name, code and level, "Other…" revealing name and code fields, and level with "Other…" plus text.
4. THE request SHALL map: exam → `examContext.examName/examCode`, level → `targetDifficulty`, a custom level → appended to `styleGuidelines`, objective → `examContext.objective`, reference notes → `referenceChunks` (caller ids `note-1`…).

## Requirement 9: Progress and results

1. Progress, polling, failure handling and restore-after-reload SHALL keep spec 08's behaviour (Requirement 4.3, 4.4, 4.9 there).
2. THE results SHALL show, per the prototypes: verdict hero (themed word + backend verdict, answer key change, attempts, re-check count, cited count), original vs corrected key, tabs Overview (tiles) → Findings (accordions with "read more") → corrected question side by side with the change list → Evidence (citations, unresolved findings, screening records).
3. THE app SHALL display only values the backend returned and SHALL NOT compute or upgrade a verdict.
4. "Copy corrected question" SHALL copy the corrected stem and options with the key marked; "next question" SHALL clear the entry but keep the exam session.

## Requirement 10: Narrator

1. THE proxy SHALL expose `POST /api/narrate` with `{ inspectionId, theme }` (theme `containment` or `mad`), behind the same session gate and a per-user limit.
2. THE server SHALL fetch the inspection report itself from the API and SHALL NOT accept feedback text from the browser.
3. THE narrator SHALL rewrite only feedback texts (review explanations, suggestions, re-check explanations, change what/why, unresolved findings, citation notes) and SHALL validate each item; an invalid item SHALL keep its original wording.
4. THE narration SHALL use the theme's lexicon vocabulary and SHALL be rejected per item if it borrows the other theme's signature words.
5. THE result SHALL be cached per inspection and theme for the server instance's life, so switching back does not call Bedrock again.
6. THE results SHALL show a "narrated by AI" bar with "show original wording"; Professional SHALL show the original wording and never call the narrator.
7. IF the narrator fails or is switched off (`QD_NARRATOR_ENABLED=false`), THEN THE results SHALL show the original wording with a short note, and the inspection result SHALL be unaffected.
8. THE Amplify environment role SHALL get `bedrock:InvokeModel` only on the Nova Pro EU inference profile and its foundation-model ARNs in the regions that profile routes to.

## Requirement 11: Tests, deploy and verification

1. Unit tests (Vitest): lexicon rules, narrator validation and fallback, request mapping, validation, sign-up/sign-in error messages.
2. Browser integration tests (Playwright, real proxy + mock upstream): Gate sign-in and sign-up per door, theme switching with scares (clip played, Professional none), entry → progress → results per theme, 401 → Gate → restore, narrator fallback.
3. Deployed tests on the preview: sign in as the demo account; sign in as the judges account; sign-up of a fresh mock address answers "Check your email" and that account cannot sign in or call `/api` while unverified; one real inspection; narration in both voices; theme switching. Credentials and URLs from environment variables only.
4. THE agent SHALL ask before creating test accounts on a deployed environment and SHALL delete every account it created after the run (the judges and demo accounts are kept).
5. AFTER each preview deploy, THE agent SHALL update `docs/kiroween/after-deploy-report.md` with measured results.
6. THE agent SHALL NOT deploy to the Amplify `production` environment without the owner's explicit yes.
