#!/usr/bin/env bash
# Creates (or updates) the least-privilege IAM roles for one Amplify Gen 3 environment of the
# QuestionDoctor frontend, then attaches the environment role in `full` role-permissions mode.
#
# Why: the /api proxy must call the IAM-only QuestionDoctor API (execute-api). Amplify's default
# `scoped` mode only grants typed integrations, so the environment needs a role of our own.
#
# Two roles:
#   questiondoctor-amplify-<env>      the environment role: Amplify baseline (build/runtime log
#                                     streams, cache revalidation, backend connect + DB token),
#                                     sts:AssumeRole on the invoker role only, and bedrock:InvokeModel
#                                     for the /api/narrate step (server/bedrockComplete.ts builds its
#                                     Bedrock client from the default provider chain, i.e. this role;
#                                     it never assumes the invoker role).
#   questiondoctor-api-invoker-<env>  assumed by the /api proxy; allows only execute-api:Invoke on
#                                     POST /v1/inspections and GET /v1/inspections/*.
# The proxy signs with the invoker session, not the environment session: API Gateway answered
# HTTP 500 (Lambda never invoked) to requests signed directly with the Amplify environment-role
# session, while a plain STS session works (diagnosed 2026-12-03, see the spec 08 notes).
#
# Narrator Bedrock grant (spec 09, Req 10.8): Converse (not streamed) authorizes bedrock:InvokeModel
# only. The EU cross-region profile needs InvokeModel on the profile ARN and on the foundation-model
# ARN in every region it routes to; that region list is read from the profile at run time
# (get-inference-profile), and the model statement is conditioned on bedrock:InferenceProfileArn,
# so the model is reachable only through this one profile.
#
# No wildcard actions. Account id, API id, app name and the profile's regions are resolved at run
# time, never committed.
#
# Usage: frontend/scripts/amplify-role.sh [env] [--print-policies]   (default env: preview)
#   --print-policies  resolve the ids (read-only calls), print the four policy documents, write nothing.
set -euo pipefail
export AWS_PAGER=""

ENV_NAME="preview"
PRINT_ONLY=false
for arg in "$@"; do
  case "$arg" in
    --print-policies) PRINT_ONLY=true ;;
    -*) echo "unknown option: $arg" >&2; exit 2 ;;
    *) ENV_NAME="$arg" ;;
  esac
done
APP="questiondoctor"
REGION="${AWS_REGION:-eu-west-1}"
STACK="question-doctor"
ROLE="questiondoctor-amplify-${ENV_NAME}"
INVOKER="questiondoctor-api-invoker-${ENV_NAME}"
# Must match NARRATOR_MODEL_ID in server/bedrockComplete.ts and QD_NARRATOR_REGION (default eu-west-1).
NARRATOR_PROFILE_ID="eu.amazon.nova-pro-v1:0"
NARRATOR_MODEL_ID="amazon.nova-pro-v1:0"
NARRATOR_REGION="${QD_NARRATOR_REGION:-eu-west-1}"

ACCOUNT="$(aws sts get-caller-identity --query Account --output text)"
API_ID="$(aws cloudformation describe-stack-resources --stack-name "$STACK" --region "$REGION" \
  --logical-resource-id QuestionDoctorApi --query 'StackResources[0].PhysicalResourceId' --output text)"
API_ARN="arn:aws:execute-api:${REGION}:${ACCOUNT}:${API_ID}/prod"
ENV_ARN="arn:aws:amplifygen3:${REGION}:${ACCOUNT}:app/${APP}/environment/${ENV_NAME}"
PROFILE_ARN="arn:aws:bedrock:${NARRATOR_REGION}:${ACCOUNT}:inference-profile/${NARRATOR_PROFILE_ID}"

# The foundation-model ARNs the profile routes to; every one must be this exact model, else refuse.
profile_status="$(aws bedrock get-inference-profile --region "$NARRATOR_REGION" \
  --inference-profile-identifier "$NARRATOR_PROFILE_ID" --query status --output text)"
[[ "$profile_status" == "ACTIVE" ]] || { echo "inference profile $NARRATOR_PROFILE_ID is $profile_status, not ACTIVE" >&2; exit 1; }
model_arns_json=""
for arn in $(aws bedrock get-inference-profile --region "$NARRATOR_REGION" \
  --inference-profile-identifier "$NARRATOR_PROFILE_ID" --query 'models[].modelArn' --output text); do
  # The quoted model id matches literally (its dots are not regex wildcards).
  [[ "$arn" =~ ^arn:aws:bedrock:[a-z0-9-]+::foundation-model/"${NARRATOR_MODEL_ID}"$ ]] \
    || { echo "unexpected model ARN in profile: $arn" >&2; exit 1; }
  model_arns_json+="${model_arns_json:+, }\"${arn}\""
done
[[ -n "$model_arns_json" ]] || { echo "inference profile $NARRATOR_PROFILE_ID lists no models" >&2; exit 1; }

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

cat > "$tmp/trust.json" <<EOF
{"Version": "2012-10-17", "Statement": [{
  "Effect": "Allow",
  "Principal": {"Service": "amplifygen3.amazonaws.com"},
  "Action": "sts:AssumeRole",
  "Condition": {"StringEquals": {"aws:SourceAccount": "${ACCOUNT}", "aws:SourceArn": "${ENV_ARN}"}}
}]}
EOF

cat > "$tmp/perms.json" <<EOF
{"Version": "2012-10-17", "Statement": [
  {"Sid": "AssumeApiInvoker", "Effect": "Allow", "Action": "sts:AssumeRole",
   "Resource": "arn:aws:iam::${ACCOUNT}:role/${INVOKER}"},
  {"Sid": "PushLogs", "Effect": "Allow", "Action": ["logs:CreateLogStream", "logs:PutLogEvents"],
   "Resource": [
     "arn:aws:logs:${REGION}:${ACCOUNT}:log-group:/aws/amplifygen3/${APP}/build:log-stream:*",
     "arn:aws:logs:${REGION}:${ACCOUNT}:log-group:/aws/amplifygen3/${APP}/${ENV_NAME}/runtime-logs.local:log-stream:*"]},
  {"Sid": "CreateLogGroups", "Effect": "Allow", "Action": "logs:CreateLogGroup",
   "Resource": [
     "arn:aws:logs:${REGION}:${ACCOUNT}:log-group:/aws/amplifygen3/${APP}/build:*",
     "arn:aws:logs:${REGION}:${ACCOUNT}:log-group:/aws/amplifygen3/${APP}/${ENV_NAME}/runtime-logs.local:*"]},
  {"Sid": "CacheInvalidation", "Effect": "Allow",
   "Action": ["amplifygen3:StartCacheRevalidation", "amplifygen3:ResetCache"],
   "Resource": "arn:aws:amplifygen3:${REGION}:${ACCOUNT}:app/${APP}/environment/${ENV_NAME}/deployment/*"},
  {"Sid": "BackendConnect", "Effect": "Allow", "Action": "amplifygen3:Connect",
   "Resource": "arn:aws:amplifygen3:${REGION}:${ACCOUNT}:app/${APP}/environment/${ENV_NAME}/branch/*",
   "Condition": {"StringEquals": {"aws:ResourceAccount": "${ACCOUNT}"}}},
  {"Sid": "BackendDatabaseToken", "Effect": "Allow", "Action": "signin:CreateOAuth2Token",
   "Resource": "arn:aws:signin:${REGION}:${ACCOUNT}:service-principal/amplifygen3.amazonaws.com"},
  {"Sid": "NarratorInferenceProfile", "Effect": "Allow", "Action": "bedrock:InvokeModel",
   "Resource": "${PROFILE_ARN}"},
  {"Sid": "NarratorNovaProViaProfile", "Effect": "Allow", "Action": "bedrock:InvokeModel",
   "Resource": [${model_arns_json}],
   "Condition": {"StringEquals": {"bedrock:InferenceProfileArn": "${PROFILE_ARN}"}}}
]}
EOF

cat > "$tmp/invoker-trust.json" <<EOF
{"Version": "2012-10-17", "Statement": [{
  "Effect": "Allow",
  "Principal": {"AWS": "arn:aws:iam::${ACCOUNT}:role/${ROLE}"},
  "Action": "sts:AssumeRole"
}]}
EOF

cat > "$tmp/invoker-perms.json" <<EOF
{"Version": "2012-10-17", "Statement": [
  {"Sid": "InvokeInspectionApi", "Effect": "Allow", "Action": "execute-api:Invoke",
   "Resource": ["${API_ARN}/POST/v1/inspections", "${API_ARN}/GET/v1/inspections/*"]}
]}
EOF

if $PRINT_ONLY; then
  for f in trust perms invoker-trust invoker-perms; do echo "== $f.json"; cat "$tmp/$f.json"; done
  exit 0
fi

if aws iam get-role --role-name "$ROLE" >/dev/null 2>&1; then
  aws iam update-assume-role-policy --role-name "$ROLE" --policy-document "file://$tmp/trust.json"
  echo "updated trust policy of $ROLE"
else
  aws iam create-role --role-name "$ROLE" --assume-role-policy-document "file://$tmp/trust.json" \
    --description "QuestionDoctor frontend (${ENV_NAME}): Amplify environment role" >/dev/null
  echo "created $ROLE"
fi
aws iam put-role-policy --role-name "$ROLE" --policy-name questiondoctor-frontend --policy-document "file://$tmp/perms.json"
echo "put inline policy questiondoctor-frontend on $ROLE"

if aws iam get-role --role-name "$INVOKER" >/dev/null 2>&1; then
  aws iam update-assume-role-policy --role-name "$INVOKER" --policy-document "file://$tmp/invoker-trust.json"
  echo "updated trust policy of $INVOKER"
else
  aws iam create-role --role-name "$INVOKER" --assume-role-policy-document "file://$tmp/invoker-trust.json" \
    --description "QuestionDoctor frontend (${ENV_NAME}): assumed by the /api proxy to call the inspection API" >/dev/null
  echo "created $INVOKER"
fi
aws iam put-role-policy --role-name "$INVOKER" --policy-name questiondoctor-api-invoke --policy-document "file://$tmp/invoker-perms.json"
echo "put inline policy questiondoctor-api-invoke on $INVOKER"

aws amplifygen3 var set QD_INVOKER_ROLE_ARN "arn:aws:iam::${ACCOUNT}:role/${INVOKER}" --app "$APP" --env "$ENV_NAME" >/dev/null
echo "set QD_INVOKER_ROLE_ARN on ${APP}/${ENV_NAME}"

aws amplifygen3 env edit --app "$APP" --env "$ENV_NAME" \
  --role-arn "arn:aws:iam::${ACCOUNT}:role/${ROLE}" --role-permissions-mode full
echo "attached $ROLE to ${APP}/${ENV_NAME} in full mode (takes effect on the next deploy)"
