# Design: Kiroween frontend, Amplify hosting, demos and after-deploy tests

## Architecture

```
Browser (React SPA, 3 themes)
   │  same-origin /api/*   + Amplify backend session cookie
   ▼
Amplify Gen 3 app (preview env)
   ├─ static SPA (Vite build, dist/)
   ├─ /api  Node.js server (Hono, @aws-amplifygen3/adapter-nodejs)
   │     1. createServerAuth → signed-in user, else 401
   │     2. per-user rate limit
   │     3. SigV4 sign (execute-api) with the environment role
   └─ Amplify backend: auth only (email/password with sign-up off + Google)
   │
   ▼  SigV4
API Gateway (question-doctor stack, AWS_IAM) → inspection API → runner → AgentCore harness
```

- The browser never holds AWS credentials. The server route is the only place credentials exist.
- The proxy forwards bodies and status codes unchanged. It never builds a verdict.
- Environment role: created by the agent, least privilege (Requirement 3.5), attached with
  `aws amplifygen3 env edit --role-arn ... --role-permissions-mode full` (scoped mode cannot grant `execute-api`).

## Frontend structure (`frontend/`)

| Path | Purpose |
|---|---|
| `src/domain/` | API types (mirror openapi.yaml), form validation, presentation helpers. No React. |
| `src/api/` | `InspectionClient` (submit, get), error mapping. One client for all themes. |
| `src/state/` | `useInspection` (submit, poll with back-off, restore from URL/localStorage). |
| `src/themes/` | Theme tokens (CSS variables) and copy per theme. |
| `src/components/` | Shared components: form, progress, verdict, assessments, findings, diff, theme switcher. |
| `server/` | The `/api` proxy (Hono): auth gate, rate limit, SigV4 signer. |
| `tests/` | Vitest component + unit tests (mocked). |
| `e2e/` | Playwright: integration (mock upstream), deployed, demo recording. |

Theme switching only changes `data-theme` on the root and the copy dictionary; state lives above it.

## Polling

1 s, 2 s, 3 s, then every 4 s; stop on COMPLETED/FAILED; client timeout 6 minutes
(harness timeout is 240 s). Pauses while the tab is hidden. One request in flight at a time.

## Testing and demos

- Vitest + Testing Library for components (fixtures copied from real stored inspection outputs).
- Playwright `integration` project: real proxy + mock upstream (contract fixtures, including FAILED).
- Playwright `deployed` project: `QD_BASE_URL`, `QD_DEMO_EMAIL`, `QD_DEMO_PASSWORD` from env; `@smoke` subset.
- Playwright `demo` projects record video (`video: 'on'`) into `artifacts/demos/`. Chosen over MCP video tools
  because it is reproducible without the agent; documented in the demo skill.

## UI design (approved mockups, 2026-12-03)

The first UI was replaced after design review. The approved design is defined by three standalone
mockups; the rules distilled from them are in `.kiro/steering/frontend-design.md` (loaded for
`frontend/**`).

- [Containment Lab flow](../../../docs/kiroween/prototype/containment-flow.html): one-click door
  sign-in, zombie scare over the exam screen, theme-switch scares, 2-step entry, exam session panel,
  results tabs.
- [Mad Scientist](../../../docs/kiroween/prototype/mad-scientist-mockup.html): one colour per review
  dimension (experiments as flasks), lightning, journal panel.
- [Professional](../../../docs/kiroween/prototype/pro-mockup.html): Mantine-style light theme, plain
  wording, no scare.

All three render the real stored response for inspection `vLdZTc81-elw7tRaph2NPRTENTIUxhSn`
(`live-inspection.js`) and real Nova Pro narrator output (`live-narration.js`, not edited).

Decision: the theme voice is added by a narrator in the Amplify `/api` server, on feedback texts only.
The backend API has no voice field and is not changed (rejected: a `feedbackVoice` API field, for time;
using `styleGuidelines` or `stem`, because the agent would carry the voice into the corrected question).
