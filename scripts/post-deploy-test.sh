#!/usr/bin/env bash
set -euo pipefail

# QuestionDoctor — IAM/SigV4 post-deploy smoke test
#
# Proves a deployed review API works end to end under AWS_IAM authorization:
#   1. a SigV4-signed POST to /v1/reviews returns HTTP 200 with a well-formed ReviewReport
#   2. the same POST, unsigned, returns HTTP 403 (IAM is enforced)
#
# IAM/SigV4 only — there is no API-key path and no x-api-key header.
#
# Usage:
#   scripts/post-deploy-test.sh [API_BASE_URL]
#   API_URL=https://... scripts/post-deploy-test.sh
#
# API base URL resolution (first match wins):
#   1. first positional argument
#   2. $API_URL or $API_BASE_URL
#   3. auto-discovery from the CloudFormation stack's ApiBaseUrl output
#
# Credentials come only from the standard AWS environment variables:
#   AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and optional AWS_SESSION_TOKEN.
#
# Before the assertions, a best-effort cold-start warmup primes the SnapStart-restored
# environment with up to WARMUP_ATTEMPTS signed hits (default 3, WARMUP_DELAY_SECS apart,
# default 2s). The warmup never fails the script: the assertions remain the source of truth.
#
# Overridable env vars: STACK_NAME (default question-doctor), AWS_REGION (default eu-west-1),
# API_URL / API_BASE_URL, WARMUP_ATTEMPTS (default 3), WARMUP_DELAY_SECS (default 2).
#
# Exit codes: 0 all assertions passed; 1 a failed assertion; 2 a configuration problem.
#
# Privacy: this script never echoes credentials, the session token, or full request/response
# bodies. On failure it prints only the HTTP status and a short, bounded excerpt for debugging.

AWS_REGION="${AWS_REGION:-eu-west-1}"
STACK_NAME="${STACK_NAME:-question-doctor}"
REVIEW_PATH="/v1/reviews"
EXCERPT_MAX=300
WARMUP_ATTEMPTS="${WARMUP_ATTEMPTS:-3}"
WARMUP_DELAY_SECS="${WARMUP_DELAY_SECS:-2}"

# --- Resolve the API base URL -------------------------------------------------

API_URL="${1:-${API_URL:-${API_BASE_URL:-}}}"

if [ -z "$API_URL" ]; then
  echo "No URL supplied; discovering ApiBaseUrl from CloudFormation stack '$STACK_NAME' in $AWS_REGION..."
  API_URL="$(aws cloudformation describe-stacks \
    --stack-name "$STACK_NAME" \
    --region "$AWS_REGION" \
    --query "Stacks[0].Outputs[?OutputKey=='ApiBaseUrl'].OutputValue" \
    --output text 2>/dev/null || true)"
fi

# describe-stacks emits "None" (or empty) when the output is absent.
if [ -z "$API_URL" ] || [ "$API_URL" = "None" ]; then
  echo "ERROR: could not determine the API base URL." >&2
  echo "       Pass it as an argument, set API_URL, or set STACK_NAME to a deployed stack." >&2
  exit 2
fi

API_URL="${API_URL%/}"
REVIEW_URL="${API_URL}${REVIEW_PATH}"

# --- Require AWS credentials for the signed request ---------------------------

if [ -z "${AWS_ACCESS_KEY_ID:-}" ] || [ -z "${AWS_SECRET_ACCESS_KEY:-}" ]; then
  echo "ERROR: set AWS credentials (AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY) for the signed test." >&2
  exit 2
fi

# --- Build the curl signing options (set -u safe; session token is conditional) ---

SIGV4_OPTS=(
  --aws-sigv4 "aws:amz:${AWS_REGION}:execute-api"
  --user "${AWS_ACCESS_KEY_ID}:${AWS_SECRET_ACCESS_KEY}"
  --header "Content-Type: application/json"
)
if [ -n "${AWS_SESSION_TOKEN:-}" ]; then
  SIGV4_OPTS+=(--header "x-amz-security-token: ${AWS_SESSION_TOKEN}")
fi

# --- Synthetic, non-sensitive sample question (valid SINGLE_ANSWER) -----------

read -r -d '' SAMPLE_PAYLOAD <<'JSON' || true
{
  "format": "SINGLE_ANSWER",
  "stem": "Which AWS service runs code without provisioning or managing servers?",
  "options": [
    { "id": "a", "text": "Amazon EC2", "isCorrect": false, "explanation": "EC2 provides virtual servers you manage." },
    { "id": "b", "text": "AWS Lambda", "isCorrect": true, "explanation": "Lambda runs code serverlessly on demand." },
    { "id": "c", "text": "Amazon S3", "isCorrect": false, "explanation": "S3 is object storage, not compute." }
  ]
}
JSON

# --- Helpers ------------------------------------------------------------------

# Split a curl "<body>\n<http_code>" capture into HTTP_CODE and BODY globals.
parse_response() {
  local response="$1"
  HTTP_CODE="$(printf '%s' "$response" | tail -n1)"
  BODY="$(printf '%s' "$response" | sed '$d')"
}

# Print a bounded, content-free excerpt of the response body for debugging.
print_excerpt() {
  printf 'Response excerpt: %s\n' "$(printf '%s' "$BODY" | head -c "$EXCERPT_MAX")" >&2
}

# --- Cold-start warmup: prime the SnapStart-restored env (best-effort) ---------
#
# The first signed hit after a deploy can be slow or briefly 5xx while SnapStart
# restores and primes the Lambda context. Issue up to WARMUP_ATTEMPTS signed POSTs,
# WARMUP_DELAY_SECS apart, treating 200 as warm. A 403 means signing is broken
# (the assertions below will diagnose it), so we stop retrying on 403. The warmup
# never fails the script — if it never warms, we warn and proceed to the assertions.
# Logging is content-free: status code and timing only, never body or payload.

echo "Cold-start warmup -> up to ${WARMUP_ATTEMPTS} signed POST ${REVIEW_PATH} (SnapStart prime)..."
warm=0
for (( i = 1; i <= WARMUP_ATTEMPTS; i++ )); do
  warmup_response="$(curl --silent --show-error --max-time 30 \
    "${SIGV4_OPTS[@]}" \
    --request POST \
    --data "$SAMPLE_PAYLOAD" \
    --write-out $'\n%{http_code}\n%{time_total}' \
    "$REVIEW_URL" || true)"
  warmup_time="$(printf '%s' "$warmup_response" | tail -n1)"
  warmup_code="$(printf '%s' "$warmup_response" | tail -n2 | head -n1)"
  echo "warmup attempt ${i}/${WARMUP_ATTEMPTS} -> HTTP ${warmup_code}"
  if [ "$warmup_code" = "200" ]; then
    echo "Warm: first successful warmup call took ${warmup_time}s."
    warm=1
    break
  fi
  if [ "$warmup_code" = "403" ]; then
    echo "WARN: warmup got HTTP 403 (request not authorized); stopping warmup — the signed assertion below will diagnose." >&2
    break
  fi
  if [ "$i" -lt "$WARMUP_ATTEMPTS" ]; then
    sleep "$WARMUP_DELAY_SECS"
  fi
done
if [ "$warm" -ne 1 ]; then
  echo "WARN: warmup did not reach HTTP 200 in ${WARMUP_ATTEMPTS} attempts; proceeding to assertions (they are the source of truth)." >&2
fi

# --- Assertion 1: signed request returns 200 + a well-formed ReviewReport -----

echo "Signed request -> POST ${REVIEW_PATH} (expecting HTTP 200 with an assessments array)..."
signed_response="$(curl --silent --show-error --max-time 30 \
  "${SIGV4_OPTS[@]}" \
  --request POST \
  --data "$SAMPLE_PAYLOAD" \
  --write-out $'\n%{http_code}' \
  "$REVIEW_URL" || true)"
parse_response "$signed_response"

if [ "$HTTP_CODE" != "200" ]; then
  echo "FAIL: signed request expected HTTP 200, got HTTP ${HTTP_CODE}." >&2
  print_excerpt
  exit 1
fi
if ! printf '%s' "$BODY" | grep -q '"assessments"'; then
  echo "FAIL: 200 response did not contain an 'assessments' array." >&2
  print_excerpt
  exit 1
fi
echo "PASS: signed request returned HTTP 200 with a well-formed ReviewReport."

# --- Assertion 2: unsigned request returns 403 (IAM enforced) -----------------

echo "Unsigned request -> POST ${REVIEW_PATH} (expecting HTTP 403, IAM enforced)..."
unsigned_response="$(curl --silent --show-error --max-time 30 \
  --header "Content-Type: application/json" \
  --request POST \
  --data "$SAMPLE_PAYLOAD" \
  --write-out $'\n%{http_code}' \
  "$REVIEW_URL" || true)"
parse_response "$unsigned_response"

if [ "$HTTP_CODE" != "403" ]; then
  echo "FAIL: IAM not enforced — unsigned request expected HTTP 403, got HTTP ${HTTP_CODE}." >&2
  exit 1
fi
echo "PASS: unsigned request returned HTTP 403 (IAM enforced)."

echo "All assertions passed."
exit 0
