# Requirements: Kiroween frontend, Amplify hosting, demos and after-deploy tests

## Introduction

QuestionDoctor is submitted to Kiroween 2026 (Costume Contest category). Deadline: 2026-12-04 23:00 Amsterdam.
This spec covers the work done in the submission period, in the owner's priority order:

1. Bring the current ExamSpector agent backend into this repository and name it QuestionDoctor again.
2. Host a frontend on AWS Amplify Gen 3, installed and driven through the AWS Agent Toolkit `aws-amplify` skill.
3. One inspection workflow, end to end, against the real backend.
4. Three visual themes over that one workflow: Containment Lab (default), Mad Scientist, Academic.
5. Automated browser demonstrations per feature and repeatable Playwright tests against the deployed app.
6. Kiro configuration and the Kiroween write-up kept current (including the Well-Architected review and the Amplify skill).

Owner decisions (2026-12-03):
- Backend deploys by updating the existing `question-doctor` stack in place (not a new stack).
- The frontend uses Amplify Gen 3 backend auth: Google sign-in and email/password sign-in, with a demo user for judges.
  Amplify server code calls the IAM-only API with IAM (SigV4). The API stays IAM-only.

## Glossary

- **Inspection API**: `POST /v1/inspections` (202) and `GET /v1/inspections/{id}` (200), SigV4-only (docs/api/openapi.yaml).
- **Proxy**: the frontend's only server code, the `/api` route served by the Amplify Node.js adapter.
- **Inspection failure**: an inspection whose status response (HTTP 200) has `status: FAILED`.
- **Request failure**: an HTTP 4xx/5xx from the proxy or the API.
- **Theme**: a set of design tokens and copy over the shared components. Not a separate application.

## Requirement 1: Backend migration

**User story:** As the owner, I want the newest ExamSpector backend in QuestionDoctor, so the submission runs the current agent.

1. THE repository SHALL contain every tracked ExamSpector source, test, SAM and Kiro file, renamed to QuestionDoctor (package `nl.vintik.questiondoctor`, `questiondoctor-*` physical names).
2. WHERE a file is historical evidence or hash-locked data (run reports, calibration sets, judge rubrics, split seeds), THE file SHALL be copied unchanged.
3. THE migration SHALL keep QuestionDoctor's git history, remotes, license, Stage-1 specs and articles, and SHALL NOT modify the ExamSpector repository.
4. WHEN `./gradlew build testLocal` runs, THE build SHALL pass with the same number of tests as ExamSpector's tracked suite.
5. WHEN `sam validate --lint` runs, THE template SHALL be valid.
6. THE template SHALL use no physical or account-unique name that the live `exam-spector` stack owns.
7. THE inspection API contract SHALL be unchanged: a failed inspection is HTTP 200 with `status: FAILED`.

## Requirement 2: Amplify skill and hosting

1. THE `aws-amplify` skill SHALL be installed with `aws agent-toolkit add-skill`, copied into `.kiro/skills/aws-amplify/`, and its installation evidenced in `docs/kiroween/evidence/`.
2. THE frontend SHALL be hosted on Amplify Gen 3 (`amplify.jsonc`), deployed first to the `preview` environment.
3. THE agent SHALL NOT deploy to Amplify `production` without the owner's explicit yes.
4. THE browser bundle SHALL contain no AWS credentials, secrets or IAM-signed material.

## Requirement 3: Authentication and authorization

1. THE app SHALL offer email/password sign-in and Google sign-in through Amplify Gen 3 backend auth.
2. THE email/password sign-up SHALL be disabled; a demo user SHALL exist for judges.
3. WHEN a request reaches the proxy without a signed-in session, THE proxy SHALL answer 401 and SHALL NOT call the Inspection API.
4. WHEN a signed-in user calls the proxy, THE proxy SHALL sign the call with the Amplify environment role (SigV4) and pass the API's status code and body through unchanged.
5. THE environment role SHALL allow `execute-api:Invoke` only on `POST /v1/inspections` and `GET /v1/inspections/*` of the QuestionDoctor API, plus the baseline Amplify permissions.
6. WHILE a user exceeds the per-user inspection limit, THE proxy SHALL answer 429 and SHALL NOT start an inspection.
7. THE proxy SHALL log no request or response content (method, route, status and latency only).

## Requirement 4: Inspection workflow (features A–D)

1. **Submission (A):** THE form SHALL accept a stem, 2–10 options, the correct answer(s), the format (single/multiple answer) and optional exam context and reference chunks, with the backend's limits.
2. WHEN the form is invalid, THE app SHALL show which field is wrong and SHALL NOT send a request.
3. **Progress (B):** WHEN the API answers 202, THE app SHALL show the inspection id and poll the status endpoint with back-off, stopping on COMPLETED, FAILED or a client timeout.
4. WHEN the status is FAILED, THE app SHALL show an inspection failure with its `failureReason`, distinct from a request failure.
5. **Findings (C):** WHEN the status is COMPLETED, THE app SHALL show the backend verdict, every assessment with its verdict, evidence basis and confidence, unresolved findings, citations and security findings.
6. THE app SHALL show `INSUFFICIENT_BASIS` differently from `FAIL`/`CONCERNS`.
7. **Repair (D):** WHEN a proposal exists, THE app SHALL show the original unchanged next to the proposal, the changed parts highlighted, the change list and the revalidation result.
8. THE app SHALL display only values the backend returned; it SHALL NOT compute, upgrade or invent a verdict or status.
9. WHEN the page is reloaded during or after an inspection, THE app SHALL restore the inspection from its id.

## Requirement 5: Themes (feature E)

1. THE app SHALL offer Containment Lab (default), Mad Scientist and Academic.
2. WHEN the theme changes, THE app SHALL keep the inspection, its data and its verdict, and SHALL NOT call the API.
3. THE themes SHALL share components, state and the API client; they differ only in design tokens and labels.
4. THE app SHALL meet WCAG AA contrast for text in every theme and SHALL respect `prefers-reduced-motion`.

## Requirement 6: Tests, demos and verification

1. THE frontend SHALL have component tests (mocked), browser integration tests (mock upstream behind the real proxy) and deployed end-to-end tests (Amplify preview + real API).
2. THE deployed tests SHALL take their URL and credentials from environment variables, never from committed values.
3. AFTER each completed feature, THE agent SHALL record a browser video and screenshot into `artifacts/demos/` (git-ignored).
4. AFTER each preview deployment, THE agent SHALL run the smoke suite and the deployed suite and write a pass/fail report with the frontend revision and backend stack.
5. THE final walkthrough video SHALL be under three minutes and contain no credentials, tokens or account ids.

## Requirement 7: Kiro configuration and documentation

1. THE repository SHALL contain steering for React/TypeScript, theme architecture, API contract preservation and browser testing.
2. THE repository SHALL contain a reusable skill to re-record a feature demo, and an after-deploy verification workflow.
3. No hook SHALL launch a browser or record video on ordinary file saves.
4. THE README and `docs/articles/kiroween-building-with-kiro.md` SHALL describe what was built in the submission period versus reused, including the Well-Architected review and the Amplify skill.
