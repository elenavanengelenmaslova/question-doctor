#!/usr/bin/env bash
set -euo pipefail

# QuestionDoctor — transparent demo wrapper (for screen/asciinema recording)
#
# A thin, narrated front-end over scripts/post-deploy-test.sh. It shows, on camera:
#   1. a cold-start warmup (SnapStart priming)
#   2. an unsigned request being rejected by IAM with HTTP 403
#   3. a SigV4-signed request returning HTTP 200 with a ReviewReport
#
# This script reads AWS credentials ONLY from the environment; it never fetches,
# mints, exports, reads ~/.aws, or prints credential VALUES. Mint short-lived STS
# credentials off-camera and export them before recording (see docs/DEMO.md).
#
# When the signed curl is shown, credentials are referenced by VARIABLE NAME only
# ($AWS_ACCESS_KEY_ID etc.); the shell expands them into curl without echoing them.
#
# Usage:
#   scripts/demo.sh            # discovers the API URL like post-deploy-test.sh
#   scripts/demo.sh <API_URL>  # pass an explicit API base URL
#
# Exit codes: mirrors post-deploy-test.sh (0 pass / 1 failed assertion / 2 config error).

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# --- Require credentials to already be in the environment (env-only) ----------

if [ -z "${AWS_ACCESS_KEY_ID:-}" ] || [ -z "${AWS_SECRET_ACCESS_KEY:-}" ]; then
  echo "ERROR: no AWS credentials in the environment." >&2
  echo "       This demo does NOT mint credentials. Export temporary STS creds first, e.g.:" >&2
  echo "         eval \"\$(aws sts get-session-token --duration-seconds 3600 \\" >&2
  echo "           --query 'Credentials.[AccessKeyId,SecretAccessKey,SessionToken]' --output text \\" >&2
  # The \n is meant to appear literally so the operator can copy the awk snippet verbatim.
  # shellcheck disable=SC2028
  echo "           | awk '{print \"export AWS_ACCESS_KEY_ID=\"\$1\"\\nexport AWS_SECRET_ACCESS_KEY=\"\$2\"\\nexport AWS_SESSION_TOKEN=\"\$3}')\"" >&2
  echo "       Then re-run scripts/demo.sh. See docs/DEMO.md." >&2
  exit 2
fi

echo '############################################################'
echo '#          QuestionDoctor — IAM/SigV4 review demo          #'
echo '############################################################'
echo '# Credentials come from the environment (temporary STS session).'
echo '# This demo references them by variable name only — values are never shown.'
echo

echo '# The signed path uses curl built-in SigV4, referencing variables (not values):'
echo "#   curl --aws-sigv4 \"aws:amz:\${AWS_REGION}:execute-api\" \\"
# Single quotes are intentional: show the variable NAMES literally, never their values.
# shellcheck disable=SC2016,SC1003
echo '#        --user "$AWS_ACCESS_KEY_ID:$AWS_SECRET_ACCESS_KEY" \'
# shellcheck disable=SC2016
echo '#        --header "x-amz-security-token: $AWS_SESSION_TOKEN" ...'
echo '# The shell expands those variables into curl without printing them.'
echo

echo '# 1) Cold-start warmup (SnapStart)'
echo '# 2) Unsigned request -> IAM rejects with 403'
echo '# 3) Signed SigV4 request -> 200 + ReviewReport'
echo '# Running scripts/post-deploy-test.sh so all three happen live...'
echo

# Hand off to the real test script; "$@" forwards an optional API base URL.
"${SCRIPT_DIR}/post-deploy-test.sh" "$@"
