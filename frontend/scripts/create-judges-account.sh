#!/usr/bin/env bash
# Creates the judges' sign-in account on one deployed Amplify Gen 3 environment of the QuestionDoctor
# frontend (spec 09, Requirement 2a), with the email marked verified so judges never need an inbox.
#
# - The password is generated locally (openssl rand -base64 24, 32 characters; the backend needs 12+).
# - It reaches the CLI on stdin only (`printf` is a shell builtin, so it never appears in argv / ps),
#   is never printed, and is saved only to ~/.questiondoctor/judges-credentials (dir 700, file 600).
# - The file is written before the account is created, so a created account never loses its password.
# - Idempotent: if the account already exists the script says so and exits 3 without touching it.
# - Production is refused outright (the owner creates or edits production accounts by hand).
#
# Usage: frontend/scripts/create-judges-account.sh [--env preview] [--email judges@questiondoctor.example]
#                                                   [--branch-arn <arn>] [--force] [--help]
set -euo pipefail
export AWS_PAGER=""

usage() {
  cat <<'EOF'
Create the QuestionDoctor judges account (email verified) on a deployed Amplify environment.

Options:
  --env <name>        Amplify environment (default: preview). production/prod is refused.
  --email <address>   Account email (default: judges@questiondoctor.example). Must be on a
                      reserved .example test domain; never a real person's address.
  --branch-arn <arn>  Backend branch, only needed when the environment has several branches.
  --force             Replace an existing ~/.questiondoctor/judges-credentials (a timestamped
                      backup with the same 600 mode is kept). Never resets an existing account.
  -h, --help          Show this help.

Exit codes: 0 created, 2 bad usage or refused, 3 account already exists, 1 other failure.
The password is never printed. Read it from ~/.questiondoctor/judges-credentials.
EOF
}

ENV_NAME="preview"
EMAIL="judges@questiondoctor.example"
BRANCH_ARN=""
FORCE=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --env) ENV_NAME="${2:?--env needs a value}"; shift 2 ;;
    --email) EMAIL="${2:?--email needs a value}"; shift 2 ;;
    --branch-arn) BRANCH_ARN="${2:?--branch-arn needs a value}"; shift 2 ;;
    --force) FORCE=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1 (see --help)" >&2; exit 2 ;;
  esac
done

if [[ ! "$ENV_NAME" =~ ^[a-z0-9][a-z0-9-]*$ ]]; then
  echo "Invalid environment name: $ENV_NAME" >&2; exit 2
fi
case "$ENV_NAME" in
  production|prod)
    echo "Refused: this script never creates accounts in '$ENV_NAME'." >&2; exit 2 ;;
esac
if [[ ! "$EMAIL" =~ ^[A-Za-z0-9._+-]+@([A-Za-z0-9-]+\.)*example$ ]]; then
  echo "Refused: '$EMAIL' is not on a reserved .example test domain." >&2; exit 2
fi

CRED_DIR="$HOME/.questiondoctor"
CRED_FILE="$CRED_DIR/judges-credentials"
FRONTEND_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$FRONTEND_DIR"   # the CLI resolves the app from amplify.jsonc here

target=(--env "$ENV_NAME")
[[ -n "$BRANCH_ARN" ]] && target+=(--branch-arn "$BRANCH_ARN")

umask 077
mkdir -p "$CRED_DIR"
chmod 700 "$CRED_DIR"

if [[ -e "$CRED_FILE" && $FORCE -ne 1 ]]; then
  echo "Refused: $CRED_FILE already exists (pass --force to replace it; a backup is kept)." >&2
  exit 2
fi

# Does the account exist already? Exit 0 = yes; "No sign-in user has the email" = no; else = error.
if lookup="$(aws amplifygen3 backend user get "${target[@]}" --email "$EMAIL" --query Email --output text 2>&1)"; then
  echo "The account $EMAIL already exists on '$ENV_NAME'. Nothing changed (password not reset)." >&2
  exit 3
elif [[ "$lookup" != *"No sign-in user has the email"* ]]; then
  echo "Could not check whether $EMAIL exists on '$ENV_NAME':" >&2
  echo "$lookup" >&2
  exit 1
fi

password="$(openssl rand -base64 24)"
if [[ ${#password} -lt 20 ]]; then
  echo "Password generation failed." >&2; exit 1
fi

# Write the credentials first (to a temp file in the same 700 directory), then create the account.
tmp_file="$(mktemp "$CRED_DIR/.judges-credentials.XXXXXX")"
trap 'rm -f "$tmp_file"' EXIT
chmod 600 "$tmp_file"
{
  printf 'QD_JUDGES_EMAIL="%s"\n' "$EMAIL"
  printf 'QD_JUDGES_PASSWORD="%s"\n' "$password"
  printf 'QD_JUDGES_ENV="%s"\n' "$ENV_NAME"
  printf 'QD_JUDGES_CREATED="%s"\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
} > "$tmp_file"

if ! verified="$(printf %s "$password" | aws amplifygen3 backend user create "${target[@]}" \
    --email "$EMAIL" --name "Judges" --email-verified --query EmailVerified --output text)"; then
  echo "Creating $EMAIL on '$ENV_NAME' failed; no credentials file was written." >&2
  exit 1
fi
unset password

if [[ -e "$CRED_FILE" ]]; then
  backup="$CRED_FILE.bak-$(date -u +%Y%m%dT%H%M%SZ)"
  mv "$CRED_FILE" "$backup"
  chmod 600 "$backup"
  echo "Kept the previous credentials file as $backup"
fi
mv "$tmp_file" "$CRED_FILE"
chmod 600 "$CRED_FILE"
trap - EXIT

echo "Created $EMAIL on '$ENV_NAME' (email verified: $verified)."
echo "Credentials (email, password, env, created): $CRED_FILE (mode 600). The password is not printed."
