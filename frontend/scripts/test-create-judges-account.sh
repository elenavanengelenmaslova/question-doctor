#!/usr/bin/env bash
# Offline test of create-judges-account.sh: a PATH-shimmed fake `aws` (in a temp dir, removed on exit)
# records every argv and the stdin of `backend user create`, and HOME points at a temp dir, so no real
# AWS call is made and ~/.questiondoctor is never touched.
#
# Asserts: the password reaches the CLI on stdin only (never argv); the credentials file is mode 600
# in a 700 dir; an existing account exits 3 and changes nothing; an existing file is refused without
# --force and backed up (mode 600) with it; production and non-.example emails are refused.
#
# Usage: frontend/scripts/test-create-judges-account.sh
set -euo pipefail

script="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/create-judges-account.sh"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin" "$work/home"

cat > "$work/bin/aws" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$FAKE_LOG/argv"
if [[ "$*" == *"backend user get"* ]]; then
  if [[ -e "$FAKE_LOG/exists" ]]; then echo "judges@questiondoctor.example"; exit 0; fi
  echo "No sign-in user has the email 'judges@questiondoctor.example'." >&2; exit 249
fi
if [[ "$*" == *"backend user create"* ]]; then
  cat > "$FAKE_LOG/stdin"
  echo True; exit 0
fi
echo "unexpected call: $*" >&2; exit 99
EOF
chmod +x "$work/bin/aws"

run() { HOME="$work/home" PATH="$work/bin:$PATH" FAKE_LOG="$work" "$script" "$@"; }
fail() { echo "FAIL: $*" >&2; exit 1; }
mode() { stat -f '%Lp' "$1" 2>/dev/null || stat -c '%a' "$1"; }
cred="$work/home/.questiondoctor/judges-credentials"

# 1. Happy path.
out="$(run 2>&1)" || fail "happy path exited non-zero: $out"
[[ -f "$cred" ]] || fail "credentials file missing"
[[ "$(mode "$cred")" == 600 ]] || fail "file mode is $(mode "$cred")"
[[ "$(mode "$work/home/.questiondoctor")" == 700 ]] || fail "dir mode wrong"
pw="$(sed -n 's/^QD_JUDGES_PASSWORD="\(.*\)"$/\1/p' "$cred")"
[[ ${#pw} -ge 20 ]] || fail "password shorter than 20"
[[ "$(cat "$work/stdin")" == "$pw" ]] || fail "stdin did not carry the password"
grep -qF -- "$pw" "$work/argv" && fail "password appeared in argv"
grep -qF -- "$pw" <<< "$out" && fail "password appeared in the output"
grep -q -- "--email-verified" "$work/argv" || fail "--email-verified not passed"
grep -q -- "--env preview" "$work/argv" || fail "--env preview not passed"
for k in EMAIL ENV CREATED; do grep -q "^QD_JUDGES_$k=" "$cred" || fail "missing $k"; done
ls "$work/home/.questiondoctor"/.judges-credentials.* >/dev/null 2>&1 && fail "temp file left behind"
echo "ok   happy path: stdin only, mode 600/700, nothing printed"

# 2. Existing file without --force is refused before any create.
: > "$work/argv"
set +e; run >/dev/null 2>&1; rc=$?; set -e
[[ $rc -eq 2 ]] || fail "existing file: exit $rc, want 2"
grep -q "user create" "$work/argv" && fail "create called despite existing file"
echo "ok   existing file refused without --force"

# 3. Existing account exits 3 and keeps the file unchanged.
before="$(shasum "$cred")"; touch "$work/exists"
set +e; run --force >/dev/null 2>&1; rc=$?; set -e
[[ $rc -eq 3 ]] || fail "existing account: exit $rc, want 3"
grep -q "user create" "$work/argv" && fail "create called for an existing account"
[[ "$(shasum "$cred")" == "$before" ]] || fail "file changed for an existing account"
rm "$work/exists"
echo "ok   existing account: exit 3, nothing changed"

# 4. --force replaces the file and keeps a 600 backup.
run --force >/dev/null 2>&1 || fail "--force run failed"
baks=("$cred".bak-*); bak="${baks[0]}"; [[ -e "$bak" ]] || bak=""
[[ -n "$bak" && "$(mode "$bak")" == 600 ]] || fail "backup missing or wrong mode"
[[ "$(mode "$cred")" == 600 ]] || fail "replaced file mode wrong"
echo "ok   --force keeps a 600 backup"

# 5. Refusals.
for args in "--env production" "--env prod" "--email someone@gmail.com"; do
  set +e; run $args >/dev/null 2>&1; rc=$?; set -e
  [[ $rc -eq 2 ]] || fail "'$args' exit $rc, want 2"
done
echo "ok   production and non-.example emails refused"
echo "all tests passed"
