# Implementation Notes — QuestionDoctor Stage 1

A working scratchpad feeding the living article
(`building-serverless-ai-exam-question-reviewer.md`). Capture raw material here first; promote
verified, polished details into the article at milestone boundaries. Keep entries dated and factual.
Never invent performance or cost numbers — record only measured values. Never store secrets here.

## Interesting problems encountered

- _(none yet)_

## Technical decisions and rationale

- **2026-11-13 — Direct Bedrock invocation, not AgentCore (Stage 1).** Keep the review engine
  independent of its runtime so Stage 2 can introduce Bedrock Managed Agents without rewriting the
  core. Simpler, cheaper, fewer moving parts for a hackathon submission.
- **2026-11-13 — Seven independent review dimensions.** Five always run (factual, clarity,
  answer/distractor quality, difficulty, exam style); objective-alignment and reference-support run
  only when the exam context supplies the relevant material. Dimensions are independent — no verdict
  drives another.
- **2026-11-13 — Evidence basis on every assessment.** `SUPPLIED_GUIDELINES` vs `MODEL_KNOWLEDGE` vs
  `INSUFFICIENT_BASIS`, with an invariant that an `INSUFFICIENT_BASIS` assessment cannot be
  high-confidence. This is the honesty story the article should foreground.
- **2026-11-13 — No CI/CD in Stage 1.** Manual `sam build && sam deploy`. Pipelines are Stage 2.

## Potential article examples (verify before publishing)

- The `AiReviewPort` interface + `ReviewQuestionUseCase` parallel fan-out (clean-architecture section).
- The `Assessment.init` invariant enforcing evidence-basis/confidence consistency (structured-results
  section).
- The scoped `bedrock:InvokeModel` IAM statement in the SAM template (deployment/security section).

## Measured performance and cost observations

- _(none yet — do not fill in until measured against real AWS)_

## Useful AWS documentation references

- _(collect links as used — Bedrock Runtime InvokeModel/Converse, Lambda SnapStart for Java, API
  Gateway API keys & usage plans, IAM least-privilege for Bedrock)_

## Kiro Memory

Status: **enabled in "use and learn" mode** (recalls stored preferences and auto-captures new durable
context). Could not be enabled/written from the agent (no memory tool; the store
`~/.kiro/memories/memories.db` is Kiro-managed) — done by the user via the command palette.

Durable, non-secret preferences to keep stored:

- "I always use Clean Architecture: domain / application / infra:aws:* multi-module Kotlin, dependencies
  inward only, ports in application, adapters in infra, base package nl.vintik.<project>."
- "My default MCP server: aws-docs (AWS Documentation MCP) for Bedrock / Lambda / IAM / SDK guidance."

Keep durable project *rules* in version-controlled steering; keep personal cross-project *preferences*
in Memory. Never store secrets in Memory.

## Kiroween category

**Costume Contest** — the submission is framed around a polished, haunting UI (the themed Stage 3
"Kiroween" result view). QuestionDoctor is the app; the themed frontend is the showcase.

## Pending user actions (agent could not do these — guardrails / UI-only)

These are blocked for the agent by permission rules or are UI-only; do them yourself:

1. **Create `.kiroignore`** at the repo root (agent is denied writing it — it governs agent context).
   Contents:
   ```
   .gradle/
   build/
   .kotlin/
   .git/
   .vscode/
   .idea/
   .aws-sam/
   .env
   .env.*
   samconfig.local.toml
   *.class
   *.jar
   *.war
   *.log
   ```
   (Keep `!gradle/wrapper/gradle-wrapper.jar` out of scope — that exclusion belongs in `.gitignore`,
   already handled; `.kiroignore` only shapes what the agent sees.)

2. **Create `.kiro/settings/mcp.json`** (agent is denied writing `.kiro/settings/`). Contents:
   ```json
   {
     "mcpServers": {
       "aws-docs": {
         "command": "uvx",
         "args": ["awslabs.aws-documentation-mcp-server@latest"],
         "env": { "FASTMCP_LOG_LEVEL": "ERROR" },
         "disabled": false,
         "autoApprove": ["read_documentation", "search_documentation"]
       }
     }
   }
   ```
   Note: `aws-docs` needs `uvx` (install `uv`) and does NOT touch your AWS account (docs only).

3. **Install Powers via the Powers panel** (UI-only; no install tool). `action=configure` opens it, or
   click the Powers icon → Add Custom Power:
   - Local directory: `powers/kotlin-sam-least-privilege` (our custom power, already in the repo).
   - AWS SAM Kiro Power (official) and aws-serverless-kiro-power (Gunnar Grosch) from their repos.

4. **Enable Memory** and paste the two preference strings (see the Memory section above).

AWS profile/region confirmed available: profile `default`, region `eu-west-1` (matches steering).

## Useful references

- Kiro real-project lessons (lean steering, `.kiroignore`, narrow hooks, Auto model, story-sized
  features): https://builder.aws.com/content/3K6miOMYmYwrUz4TudaPcMOtqKs/kiro-in-a-real-project-things-i-wish-i-knew-before-i-started
- Testing AI apps / evals & judge calibration: https://builder.aws.com/content/3KfiN7tGSyq1cAznvcG1d8Hhg3t/testing-production-ai-applications-on-aws

## Known gaps / TODO in the implementation

- `BedrockReviewAdapter.assess` — Bedrock invocation + JSON-schema parse is a marked TODO.
- Deterministic structural validation — not implemented yet.
- Tests — test source roots scaffolded but empty.
