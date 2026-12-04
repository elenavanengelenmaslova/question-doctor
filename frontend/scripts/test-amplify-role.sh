#!/usr/bin/env bash
# Offline test of amplify-role.sh: a PATH-shimmed fake `aws` (in a temp dir, removed on exit) answers
# the read-only lookups and records every argv, so no real AWS call is made and nothing is written.
#
# Asserts (spec 09, Req 10.8): the narrator grant is bedrock:InvokeModel only, on the profile ARN and
# on exactly the foundation-model ARNs the profile lists, the model statement carries the
# bedrock:InferenceProfileArn condition, no statement uses a wildcard action or a bare "*" resource,
# no aws-marketplace action appears; --print-policies makes no write call; the default run still
# puts the same document; an inactive profile or an unexpected model ARN is refused before any write.
#
# Usage: frontend/scripts/test-amplify-role.sh   (needs jq)
set -euo pipefail

script="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/amplify-role.sh"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin"
ACCT="111122223333"
PROFILE_ARN="arn:aws:bedrock:eu-west-1:${ACCT}:inference-profile/eu.amazon.nova-pro-v1:0"
M1="arn:aws:bedrock:eu-west-1::foundation-model/amazon.nova-pro-v1:0"
M2="arn:aws:bedrock:eu-central-1::foundation-model/amazon.nova-pro-v1:0"

cat > "$work/bin/aws" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$FAKE_LOG/argv"
case "$*" in
  "sts get-caller-identity"*) echo "$FAKE_ACCT" ;;
  "cloudformation describe-stack-resources"*) echo "abc123defg" ;;
  "bedrock get-inference-profile"*"--query status"*) echo "$FAKE_STATUS" ;;
  "bedrock get-inference-profile"*"modelArn"*) printf '%s\n' "$FAKE_MODELS" ;;
  "iam get-role "*) exit 0 ;;
  "iam put-role-policy"*"questiondoctor-frontend"*)
    all="$*"; doc="${all##*file://}"; cp "${doc%% *}" "$FAKE_LOG/put-perms.json" ;;
  "iam update-assume-role-policy"*|"iam put-role-policy"*|"amplifygen3 var set"*|"amplifygen3 env edit"*) : ;;
  *) echo "unexpected call: $*" >&2; exit 99 ;;
esac
EOF
chmod +x "$work/bin/aws"

run() {
  PATH="$work/bin:$PATH" FAKE_LOG="$work" FAKE_ACCT="$ACCT" \
    FAKE_STATUS="${STATUS:-ACTIVE}" FAKE_MODELS="${MODELS:-$M1	$M2}" "$script" "$@"
}
fail() { echo "FAIL: $*" >&2; exit 1; }
perms_of() { awk '/^== perms.json/{f=1;next} /^== /{f=0} f' "$1"; }
writes() { grep -E "^(iam (create-role|update-assume-role-policy|put-role-policy)|amplifygen3 (var set|env edit))" "$work/argv" || true; }

# 1. --print-policies: correct grant, read-only.
: > "$work/argv"
run preview --print-policies > "$work/out" || fail "--print-policies exited non-zero"
perms_of "$work/out" > "$work/perms.json"
jq -e . "$work/perms.json" >/dev/null || fail "perms.json is not valid JSON"
[[ -z "$(writes)" ]] || fail "--print-policies made a write call: $(writes)"
echo "ok   --print-policies is read-only and prints valid JSON"

p="$work/perms.json"
jq -e --arg a "$PROFILE_ARN" '[.Statement[] | select(.Sid=="NarratorInferenceProfile")] | length==1
  and .[0].Action=="bedrock:InvokeModel" and .[0].Resource==$a and (.[0].Condition==null)' "$p" >/dev/null \
  || fail "NarratorInferenceProfile statement wrong"
jq -e --arg a "$PROFILE_ARN" --arg m1 "$M1" --arg m2 "$M2" '[.Statement[] | select(.Sid=="NarratorNovaProViaProfile")]
  | length==1 and .[0].Action=="bedrock:InvokeModel" and (.[0].Resource|sort)==([$m1,$m2]|sort)
  and .[0].Condition=={"StringEquals":{"bedrock:InferenceProfileArn":$a}}' "$p" >/dev/null \
  || fail "NarratorNovaProViaProfile statement wrong"
jq -e '[.Statement[] | select((.Action|tostring)|test("bedrock:"))] | length==2' "$p" >/dev/null \
  || fail "bedrock actions outside the two narrator statements"
jq -e '[.Statement[] | .Action | if type=="array" then .[] else . end
  | select(.=="*" or endswith(":*") or startswith("aws-marketplace:"))] | length==0' "$p" >/dev/null \
  || fail "wildcard or marketplace action present"
jq -e '[.Statement[] | .Resource | if type=="array" then .[] else . end | select(.=="*")] | length==0' "$p" >/dev/null \
  || fail "bare * resource present"
grep -q "$ACCT" "$p" || fail "account id not resolved at run time"
echo "ok   narrator grant: InvokeModel only, profile + listed model ARNs, condition present, no wildcards"

# 2. Default run (no flag) still writes, and puts the same document.
: > "$work/argv"
run preview > /dev/null || fail "default run exited non-zero"
grep -q "^iam put-role-policy --role-name questiondoctor-amplify-preview --policy-name questiondoctor-frontend" "$work/argv" \
  || fail "default run did not put questiondoctor-frontend"
cmp -s <(jq -S . "$work/put-perms.json") <(jq -S . "$p") || fail "default run put a different document"
echo "ok   default run unchanged: puts the same inline policy"

# 3. Refusals happen before any write.
for case in "status" "model"; do
  : > "$work/argv"
  if [[ $case == status ]]; then STATUS=LEGACY; MODELS=""; else STATUS=""; MODELS="$M1	arn:aws:bedrock:eu-west-1::foundation-model/amazonXnova-pro-v1:0"; fi
  set +e; STATUS="${STATUS:-ACTIVE}" MODELS="$MODELS" run preview >/dev/null 2>&1; rc=$?; set -e
  unset STATUS MODELS
  [[ $rc -ne 0 ]] || fail "$case case did not refuse"
  [[ -z "$(writes)" ]] || fail "$case case wrote before refusing"
done
echo "ok   inactive profile and unexpected model ARN refused before any write"
echo "all tests passed"
