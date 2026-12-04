# Tasks: the real themed frontend

Status as of 2026-12-04. Checked = done and verified. Requirement numbers refer to `requirements.md`.

## Already done (before this spec)

- [x] 0.1 Approved prototypes for all three themes, linked (`docs/kiroween/prototype/`), checked by `scripts/check-prototypes.mts` and `check-theme-switching.mts` (Chromium + WebKit)
- [x] 0.2 Lexicon `src/themes/lexicon.ts` with per-theme signature words; `tests/lexicon.test.ts` (Req 7.2)
- [x] 0.3 Narrator uses the lexicon and rejects other-theme words; `server/narrator.test.ts` (Req 10.3–10.4)
- [x] 0.4 Mad Scientist prototype reads all its words from the lexicon; no Containment words on its screens (browser scan)

## Phase 1 — Auth: sign-up, Google later (Req 1–4)

- [x] 1.0 Demo account is already email-verified on preview (`EmailVerified: true`), so verification can be switched on safely (Req 2b)
- [x] 1.1 `amplify.jsonc`: `requireEmailVerification: true`, remove `disableSignUp`, keep `enabled: true`, `minPasswordLength: 12`; validate with `aws amplifygen3 local run` (Req 2.2)
- [x] 1.2 On a local stack: confirm sign-up (no session), unverified sign-in (403 `EMAIL_NOT_VERIFIED`), the verification link's return and whether it signs in; record the codes (Req 2.3–2.5)
- [x] 1.3 `session.ts`: `signUpWithPassword`, `resendVerification`, error mapping from 1.2; local test auth gets the same methods (Req 2)
- [x] 1.4 Proxy: reject sessions with an unverified email (401) + test (Req 2.8)
- [x] 1.5 `/api/config` public feature flags (`signUp`, `google`, `narrator`) + tests (Req 2.9, 3.1–3.2)
- [x] 1.6 Gate: sign-in / create-account card, doors as submit, "Check your email" with resend (60 s), verified return, field errors, accessible names, focus ring (Req 1, 2.1–2.7, 2.10)
- [x] 1.7 Judges account: `scripts/create-judges-account.sh` (generated password on stdin, `--email-verified`, saved to `~/.questiondoctor/judges-credentials`, never printed); run on preview after the owner's go-ahead (Req 2a)
- [x] 1.8 Top bar user + sign out; 401 → Gate with draft kept and restored (Req 4)
- [x] 1.9 Google button behind the `google` flag; owner adds the OAuth client and BACKEND secret later (Req 3)

## Phase 2 — Themes, skins, scares (Req 6, 7)

- [x] 2.1 ThemeContext on the lexicon (`containment | mad | pro`), persisted, old ids migrated (Req 6.5)
- [x] 2.2 Bundled fonts (`@fontsource/*`, pinned); theme CSS for the three looks from the prototypes (Req 6.1, 6.6)
- [x] 2.3 ScareOverlay: clip registry, canplay wait, skip, reduced motion, theme applied while dark; scare on every switch, none for Professional (Req 6.2–6.3)
- [x] 2.4 Every component reads words from `L`; no hard-coded theme strings (Req 7.1)

## Phase 3 — Entry and exam session (Req 8)

- [x] 3.1 `useEntry` 2-step state + validation with backend limits; draft in `localStorage` (Req 8.1–8.2)
- [x] 3.2 `ExamSessionPanel` presets, Other…, level Other…; phone bottom sheet (Req 8.3)
- [x] 3.3 `toRequest` mapping + unit tests (Req 8.4)
- [x] 3.4 Skins: stepper, answer rows (vials for Mad Scientist), extras (Req 6.1)

## Phase 4 — Progress and results (Req 9)

- [x] 4.1 Progress per theme on the existing polling hook (Req 9.1)
- [x] 4.2 `useResultsView` on the real stored report + tests (Req 9.2–9.3)
- [x] 4.3 Hero, key change, tabs, Overview (flasks for Mad Scientist), Findings with read more, Fix, Evidence (Req 9.2)
- [x] 4.4 Copy corrected question; next question keeps the exam session (Req 9.4)

## Phase 5 — Narrator (Req 10)

- [x] 5.1 `POST /api/narrate`: gate, limit, server-side report fetch, 409 not ready, LRU cache, kill switch, content-free logs + tests (Req 10.1–10.2, 10.5, 10.7)
- [x] 5.2 `useNarration` + narrator bar with "show original wording"; never for Professional (Req 10.6)
- [x] 5.3 IAM: `bedrock:InvokeModel` on the Nova Pro profile + model ARNs in `amplify-role.sh` — owner confirms before it runs (Req 10.8)
- [x] 5.4 Open check C1: Amplify `/api` route duration vs one Nova Pro call; split if needed

## Phase 6 — Tests, deploy, verify (Req 11)

- [x] 6.1 Vitest: all new units green; `npm run typecheck`, `npm run lint`
- [x] 6.2 Playwright integration: sign-in + sign-up per door, switching with scares, flows per theme, no borrowed words on screen, 401 restore, narrator fallback
- [x] 6.3 Preview deploy (`aws amplifygen3 deploy --env preview`); never production without the owner's yes (Req 11.6)
- [ ] 6.4 Deployed tests: demo and judges sign-in, sign-up shows "Check your email" and the unverified account is refused (ask first, delete after), one real inspection, narration both voices, switching (Req 11.3–11.4)
- [ ] 6.5 Update `docs/kiroween/after-deploy-report.md` with measured results (Req 11.5)

## Deferred / open

- Deferred by the owner: an overall limit on how much people can try (Req 5.5). Own spec later; the shared judges account counts as one user for the per-user limit.
- Google OAuth client: when it exists, which environment(s) get it
- Submission notes: put the judges' email and password in the private judging notes (owner)
