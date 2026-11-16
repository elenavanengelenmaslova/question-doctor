# QuestionDoctor — Recording a Transparent Demo

This guide records a short, honest demo of the deployed IAM/SigV4 review API:
a SnapStart cold-start warmup, an unsigned request rejected with HTTP 403, and a
SigV4-signed request returning HTTP 200 with a `ReviewReport`.

The demo is deliberately transparent: every `curl` command is visible, but no
credential value is ever shown. Credentials are minted **off camera** and referenced
on camera only by their shell **variable names**.

## Prerequisites

- The `question-doctor` stack is already deployed (default region `eu-west-1`).
- `curl` with SigV4 support (`--aws-sigv4`), `asciinema`, and `agg` installed.
- Permission to call the API: `execute-api:Invoke` on the review endpoint.

## (a) OFF-CAMERA — provide credentials

Do this **before** you start recording. It is the only step that touches
credentials, and it stays off camera. You have two options — the **profile**
option is recommended because no raw access keys ever enter your shell.

### Option 1 (recommended) — use a named AWS profile

If your credentials are already in `~/.aws/credentials` (e.g. a `default`
profile), just point the scripts at the profile. `scripts/post-deploy-test.sh`
resolves it with the sanctioned `aws configure export-credentials` API and feeds
the result only into `curl`'s SigV4 signing options — nothing is exported into
your environment and no value is printed:

```bash
export AWS_PROFILE=default
export AWS_REGION=eu-west-1 STACK_NAME=question-doctor
```

You can also pass the profile as a flag instead of the env var:

```bash
AWS_PROFILE=default STACK_NAME=question-doctor ./scripts/post-deploy-test.sh
# or:  ./scripts/post-deploy-test.sh --profile default
```

### Option 2 — mint short-lived credentials into the environment

Alternatively, mint a temporary STS session (1 hour) and export the three
standard AWS environment variables. The script uses these as-is when they are
present (they take precedence over `AWS_PROFILE`):

```bash
eval "$(aws sts get-session-token --duration-seconds 3600 --query 'Credentials.[AccessKeyId,SecretAccessKey,SessionToken]' --output text | awk '{print "export AWS_ACCESS_KEY_ID="$1"\nexport AWS_SECRET_ACCESS_KEY="$2"\nexport AWS_SESSION_TOKEN="$3}')"
export AWS_REGION=eu-west-1 STACK_NAME=question-doctor
```

Notes:
- With Option 1 the profile credentials are resolved on the fly and never
  exported; with Option 2 the **temporary** session credentials (not long-lived
  keys) live in the environment until they expire.
- Neither `scripts/demo.sh` nor `scripts/post-deploy-test.sh` prints credential
  values. With a profile, the script calls `aws configure export-credentials`
  and keeps the result in its own shell variables; with env keys, it reads them
  from the environment.
- The demo script references env keys by variable name (`$AWS_ACCESS_KEY_ID`,
  etc.); the shell expands them into `curl` without echoing them to the terminal.

## (b) ON-CAMERA — record the demo

Start recording, run the demo wrapper, then exit the recording shell:

```bash
asciinema rec question-doctor-demo.cast
./scripts/demo.sh
exit
```

`scripts/demo.sh` prints short narration lines and then runs
`scripts/post-deploy-test.sh`, so the recording captures, in order:

1. the cold-start warmup (SnapStart priming, with the first warm call's latency),
2. the unsigned request being rejected with HTTP 403 (IAM enforced), and
3. the SigV4-signed request returning HTTP 200 with a `ReviewReport`.

Render the recording to a GIF with `agg`:

```bash
agg question-doctor-demo.cast question-doctor-demo.gif
```

### Tuning the warmup (optional)

The warmup attempt count and delay are overridable via environment variables
(defaults shown):

```bash
export WARMUP_ATTEMPTS=3   # number of signed warmup hits
export WARMUP_DELAY_SECS=2 # seconds between warmup attempts
```

## (c) SECURITY

- **Prefer a named profile, or temporary session credentials.** With
  `AWS_PROFILE` the script resolves credentials via `aws configure
  export-credentials` and keeps them in its own shell variables — no raw keys in
  your environment. If you instead export env keys, use `aws sts
  get-session-token` (or an assumed role) so they expire quickly. Do not export
  long-lived IAM user access keys.
- **Values are never shown.** The off-camera `eval` sets the variables silently;
  on camera, `curl` receives `$AWS_ACCESS_KEY_ID`, `$AWS_SECRET_ACCESS_KEY`, and
  `$AWS_SESSION_TOKEN` by variable expansion, which does not print their values.
- **The `.cast` references variable names, not secrets.** Nothing in the recorded
  script fetches, exports, or prints a credential value, so the recorded cast and
  the rendered GIF contain only variable names and HTTP status codes — no secrets.
- **Content-free output.** The scripts log only HTTP status codes and a warmup
  timing number; they never print request payloads or response bodies.
- **Account ID is not sensitive** but can appear in the API URL. If you prefer,
  crop or trim it from the final GIF — it does not need to be hidden for safety.
- After recording, you can let the temporary credentials expire or clear them with
  `unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN`.
