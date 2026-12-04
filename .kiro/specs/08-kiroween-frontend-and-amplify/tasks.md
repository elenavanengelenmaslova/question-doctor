# Tasks: Kiroween frontend, Amplify hosting, demos and after-deploy tests

Status as of 2026-12-03 16:35 UTC. Checked = done and verified.

## Phase 1 — Backend migration (Requirement 1)

- [x] 1.1 Compare both repositories (file lists, content diffs, deployed stacks)
- [x] 1.2 Copy and rename ExamSpector into QuestionDoctor (700 renamed, 80 history files unchanged under `docs/examspector/`)
- [x] 1.3 Keep hash-locked judge rubrics, calibration data and split seeds unchanged
- [x] 1.4 `./gradlew build testLocal`: 1278 tests, 0 failures (matches ExamSpector's tracked suite)
- [x] 1.5 `sam validate --lint` passes
- [x] 1.6 Changeset for the `question-doctor` stack: 176 add, 4 modify in place, 2 remove old versions, 0 replacements
- [x] 1.7 First execution rolled back: AgentCore policy names are account-unique and ExamSpector owns them. Fixed by naming them `QD_*`; new changeset created
- [x] 1.8 Owner executes the changeset (Kiro's guard blocks the agent) and the stack reaches UPDATE_COMPLETE
- [x] 1.9 Post-deploy test: one real inspection reached COMPLETED / REPAIRED in 64 s (`frontend/scripts/smoke-inspection.ts`)
- [ ] 1.10 Migration report `docs/kiroween/migration-report.md`; NOTICE and README attribution

## Phase 2 — Amplify skill and auth (Requirements 2, 3)

- [x] 2.1 AWS CLI 2.43.2 (`aws amplifygen3`), Node 22, `aws agent-toolkit add-skill --skill-name aws-amplify`
- [x] 2.2 Skill copied to `.kiro/skills/aws-amplify/`; evidence `docs/kiroween/evidence/amplify-skill-agent-toolkit.txt`
- [x] 2.3 `amplify.jsonc` with Node.js adapter (`/api` route + `dist` static) and `backend.auth` (email/password, sign-up off; Google pending 2.8)
- [x] 2.4 Proxy: Amplify session check (401), per-user rate limit, SigV4 signer (8 proxy tests; live 401 verified)
- [x] 2.5 Least-privilege roles (`frontend/scripts/amplify-role.sh`): environment role + invoker role (execute-api on the two inspection routes only); API `InvokeRole: NONE` fix for assumed-role callers
- [x] 2.6 `aws amplifygen3 create` + first preview deploy: https://preview-poik--questiondoctor.amplify.app (deployment iekgfjga8i, backend READY)
- [x] 2.7 Demo user `demo@questiondoctor.example` on preview; password only in `~/.questiondoctor/demo-credentials`
- [ ] 2.8 Google OAuth client: moved to spec 09 (task 1.6)

## Phase 3 — Workflow and themes (Requirements 4, 5)

- [x] 3.1 Frontend scaffold: pinned deps, lint, format, tsconfig, Vite, 0 npm audit findings
- [x] 3.2 API types mirrored from openapi.yaml
- [x] 3.3 A — submission form and validation (unit + component + browser tests; demo 01)
- [x] 3.4 B — submit, poll, progress, failure vs request error, restore after reload (component + browser tests; demo 02)
- [x] 3.5 C — verdict, assessments, findings, evidence, security findings (tests on real stored outputs; demo 03)
- [x] 3.6 D — original vs proposal, highlighted diff (rewrite-aware), change list, revalidation (demo 04)
- [x] 3.7 E — themes: Containment Lab, Mad Scientist, Academic; switch without refetch (asserted 0 API calls; demo 05)

## Phase 4 — Demos (Requirement 6.3, 6.5)

- [x] 4.1 Playwright demo projects with video; one recording + screenshot per feature A–E in `frontend/artifacts/demos/`
  (local runs use the mock upstream and say so in a title card; nothing from them is presented as a live result)
- [x] 4.2 Final walkthrough recorded online (`final-walkthrough.mp4`, 96 s, `docs/kiroween/demo/README.md`): Playwright drives the deployed Amplify preview URL, signs in as the
  demo user (credentials from env, password field masked), submits a real question to the real backend, waits
  the real inspection time (no fast-forward), shows findings, proposal, revalidation and verdict, then switches
  Containment Lab → Mad Scientist → Academic on the same inspection
  - Video: Playwright `video: 'on'` at 1920x1080, chapter title cards, assembled and converted to MP4 (H.264)
    with FFmpeg for YouTube; under three minutes
  - Scene script + what each scene proves in `docs/kiroween/demo/README.md`, quoted from the real run
  - Secret scan of every frame source before use: no AWS keys, tokens, account ids, ARNs, API hostnames or
    personal Google account (Google sign-in is not shown on camera)
  - Narration: silent with captions by default; the owner may add a voice-over track before upload
  - Re-runnable: `npm run demo:record:live` with `QD_BASE_URL`, `QD_DEMO_EMAIL`, `QD_DEMO_PASSWORD`

## Phase 5 — Tests (Requirement 6)

- [x] 5.1 Component + unit + proxy tests (Vitest, 32 passing)
- [x] 5.2 Browser integration tests (real proxy + mock upstream, including FAILED, 400, 401, 404; 10 passing)
- [x] 5.3 Deployed tests (smoke + full, 6/6 passing) and `docs/kiroween/after-deploy-report.md`

## Phase 6 — Kiro configuration and docs (Requirement 7)

- [ ] 6.1 Steering: frontend conventions, themes, API contract, browser testing
- [ ] 6.2 Skill `record-feature-demo` and an after-deploy verification workflow
- [ ] 6.3 README, Kiroween write-up (Well-Architected review, Amplify skill), secret scan before going public
