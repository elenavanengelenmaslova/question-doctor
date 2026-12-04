# After-deploy verification report

Run after each Amplify preview deployment (`npm run test:e2e:deployed` from `frontend/`).
Newest run first. Only real, measured results.

## 2026-12-03 — preview, deployment after the InvokeRole fix

| Item | Value |
|---|---|
| Frontend | Amplify Gen 3 app `questiondoctor`, environment `preview`, https://preview-poik--questiondoctor.amplify.app |
| Proxy build | `proxyVersion` 2026-12-03.4 (from `/api/health`) |
| Backend | SAM stack `question-doctor` (eu-west-1), `UPDATE_COMPLETE` |
| Browser | Playwright 1.65.2, Chromium (headless) |
| Result | **6 passed, 0 failed** (1.2 min) |

| Test | Result |
|---|---|
| App loads without JavaScript errors; `/api/health` configured | pass |
| Unauthenticated `POST` and `GET` refused with 401, backend never called | pass |
| Wrong password refused; demo user signs in (sign-up closed) | pass |
| Invalid question rejected in the browser, nothing sent | pass |
| Unknown inspection id → request error 404, not an inspection failure | pass |
| Full inspection: 202, polling, COMPLETED, findings, proposal, revalidation, theme switch with 0 API calls, reload restores | pass (verdict `REPAIRED`, about 57 s) |

Console errors: none. Failed requests: none.

### Failures found on the way (and fixed, not re-run until green)

1. **HTTP 500 for every inspection from the Amplify proxy.** API Gateway answered
   `{"message": "Internal server error"}` and the Lambda was never invoked. Cause: SAM's default
   `InvokeRole` for `AWS_IAM` APIs is `CALLER_CREDENTIALS`, which set the integration credentials to
   `arn:aws:iam::*:user/*`, so only IAM *users* could call the API; any assumed-role session failed.
   Local tests passed because they sign as an IAM user. Reproduced locally by signing as an assumed
   role (500) versus the IAM user (404). Fix: `InvokeRole: NONE` in `deployment/aws/sam/template.yaml`
   (callers still need SigV4 and `execute-api:Invoke`; the API stays IAM-only).
2. **First stack update rolled back**: AgentCore policy names are unique per account, and the live
   ExamSpector stack already owned them. Fix: the template names them `QD_*`.
3. **A failed test's page snapshot contained the typed demo password.** Fixed: artifacts deleted,
   traces off for real-credential projects, and the sign-in form clears a rejected password.
