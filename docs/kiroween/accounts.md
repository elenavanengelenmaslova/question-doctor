# Sign-in accounts on deployed environments

Two ready-made accounts, both on the reserved `.example` domain (no inbox) and created with the email
marked verified, so they can sign in although the backend requires email verification. Passwords live
only outside the repository, in `~/.questiondoctor/` (dir mode 700, files mode 600), and are never
printed, committed, logged, screenshotted or recorded. `scripts/check-no-secrets.sh` refuses a commit
that contains either password.

| Account | Used for | Credentials file | Keys |
|---|---|---|---|
| `demo@questiondoctor.example` | tests and recordings (passed as `QD_DEMO_EMAIL`, `QD_DEMO_PASSWORD`) | `~/.questiondoctor/demo-credentials` | created in spec 08 task 2.7 |
| `judges@questiondoctor.example` | the judges; password goes into the private judging notes only | `~/.questiondoctor/judges-credentials` | `QD_JUDGES_EMAIL`, `QD_JUDGES_PASSWORD`, `QD_JUDGES_ENV`, `QD_JUDGES_CREATED` |

The two are separate so either password can be rotated without breaking the other.

## Creating the judges account

Get the owner's go-ahead first. From the repository root, with AWS credentials for the account that
owns the Amplify app:

```bash
frontend/scripts/test-create-judges-account.sh        # offline test, fake CLI, no AWS calls
frontend/scripts/create-judges-account.sh --env preview
```

The script generates a 32-character password (`openssl rand -base64 24`), writes the credentials file
first, then pipes the password on stdin to
`aws amplifygen3 backend user create --env <env> --email <email> --name Judges --email-verified`.
It never puts the password in argv and never prints it.

- Account already exists: exit 3, nothing changed, password not reset.
- Credentials file already exists: refused; `--force` replaces it and keeps a timestamped backup (mode 600).
- `--env production` / `prod`: refused outright. Production accounts are created by the owner by hand.
- Only `.example` addresses are accepted.
- Several backend branches in one environment: pass `--branch-arn` (the `Branch` line of
  `aws amplifygen3 deployment get -e <env>`).

Check afterwards (read-only):

```bash
cd frontend && aws amplifygen3 backend user get --env preview --email judges@questiondoctor.example --query EmailVerified
```

## Google sign-in (owner, later)

Off until the owner has a Google OAuth client. The code is already in place (spec 09 task 1.9): the
Gate shows "Sign in with Google" only when `GET /api/config` answers `google: true`, which comes from
the `/api` server variable `QD_GOOGLE_ENABLED` (default `false`). Turning it on is configuration
only, no code change (Req 3.2). The app never sees the client secret: only the Amplify backend does.

Sources: the aws-amplify skill, `references/backend-auth-config.md` (config shape, BACKEND secrets)
and `references/backend-auth-signin.md` (`signIn.social`, redirect URI). Not yet tried against a real
Google client.

Each step below changes a live environment; the agent runs none of them without the owner's yes.

1. **Find the backend URL of each environment that gets Google** (read-only). Only the URL is
   needed; `backend info` also prints the publishable key, so do not paste its full output anywhere.

   ```bash
   cd frontend
   aws amplifygen3 backend info -e preview --output json --query BackendUrl
   ```

2. **Create the OAuth client** in the Google Cloud console (OAuth client ID, type "Web
   application"). Authorised redirect URI, one per environment, exactly:

   ```text
   <BackendUrl>/auth/callback/google
   ```

   The redirect goes to the Amplify backend, not to the app: the backend exchanges the code, sets
   the session, then sends the browser back to the app's own root (`<app origin>/`). Keep the
   client secret out of the repository, chat, logs and screenshots.

3. **Store the client secret as a BACKEND secret** of each environment (on stdin, never in argv):

   ```bash
   read -rs GOOGLE_CLIENT_SECRET   # paste, Enter; nothing is echoed
   printf %s "$GOOGLE_CLIENT_SECRET" | aws amplifygen3 var set GOOGLE_CLIENT_SECRET --secret --scope BACKEND --env preview
   unset GOOGLE_CLIENT_SECRET
   ```

   `--scope BACKEND` is required: a secret with the default scope `ALL` is refused by the deploy
   when `backend.auth` references it.

4. **Add the provider to `frontend/amplify.jsonc`.** The client id is not a secret; the secret is a
   `${env:...}` reference only. For every environment at once, add to the root `backend.auth`:

   ```jsonc
   "socialProviders": {
     "google": {
       "clientId": "<client id>.apps.googleusercontent.com",
       "clientSecret": "${env:GOOGLE_CLIENT_SECRET}"
     }
   }
   ```

   For one environment only, write an `env.<env>.backend.auth` block instead. That block replaces
   the root one whole, so copy `appName` and the full `emailAndPassword` block
   (`enabled`, `requireEmailVerification`, `minPasswordLength`) into it, or password sign-in is
   switched off there. Locally, `aws amplifygen3 local run` then needs `GOOGLE_CLIENT_SECRET=...` in
   `frontend/.secrets/client_secrets.env` (git-ignored) or it refuses to start
   (`missing_client_secret`).

5. **Show the button** on the same environment(s):

   ```bash
   aws amplifygen3 var set QD_GOOGLE_ENABLED true --env preview
   ```

6. **Redeploy** (`aws amplifygen3 deploy --env preview`; `production` only with the owner's explicit
   yes). Variables and auth settings take effect on the next deployment. Check what the environment
   runs with `aws amplifygen3 env get --env preview` (`Applied backend config`).

What the user sees:

- Flag off (default), while `/api/config` loads, or if it cannot be read: no Google button.
- Flag on, provider missing (step 4 or 6 skipped): the button answers "Google sign-in is not
  configured on this deployment yet." (backend `PROVIDER_NOT_FOUND`). So set the flag last, after
  the provider is deployed.
- Flag on, provider deployed: Google's sign-in page, then back to the app, in the theme chosen last
  (default Containment Lab).

To switch it off again: `aws amplifygen3 var set QD_GOOGLE_ENABLED false --env <env>`, remove the
`socialProviders.google` block, redeploy.
