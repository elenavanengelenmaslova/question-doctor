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
- **Structural validation lives in the domain as a pure `object`.** `QuestionStructure.validate`
  encodes the review-engine invariants over the domain model with no AWS/Bedrock dependency, returning
  a sealed `StructuralValidation` (`Valid` / `Invalid`). It collects **all** violations via `buildList`
  rather than failing on the first, and every comparison is on trimmed values. This is the
  "structure checked with code, meaning checked with the model" split made concrete, and it keeps the
  cheap check ahead of any paid model call.
- **AWS SDK for Kotlin `bedrockruntime` pinned at `1.6.92`.** Pinned in the root `build.gradle.kts`
  `constraints {}` (with a `because()` note); the review module declares the dependency without a
  version. Version resolved from the official Maven Central coordinates (current stable release at
  pin time), never from the Gradle cache per the steering discovery rule. The review test source set
  now declares `net.jqwik:jqwik` and `io.mockk:mockk` (versions from root constraints) so the Stage-1
  review property/unit tests resolve; `testRuntimeClasspath` confirmed `bedrockruntime -> 1.6.92`,
  `jqwik -> 1.9.2`, `mockk -> 1.14.9`.

- **Koin wiring finalized — `reviewModule` constructs the real `BedrockReviewAdapter` (section 3
  wiring / section 8 Lambda composition).** The module now binds `AiReviewPort → BedrockReviewAdapter`
  from its already-tested collaborators: `ReviewTuning.fromEnvironment()` (the single source of the
  inference settings and size caps), `PromptBuilderService(maxReferenceEntries)`,
  `OutputSchemaValidator(maxOutputChars)`, and the server-owned `modelId` + `AI_REVIEW_ENABLED` kill
  switch from `Environment`. Every AI parameter is server-owned and read from config, never from the
  request payload — the composition root is where that guarantee becomes visible in one place.
  The `BedrockRuntimeClient` is a single, lifecycle-managed definition: built eagerly
  (`createdAtStart = true`) so the SnapStart snapshot captures a fully-initialised client instead of
  paying construction on the first request, and closed on context stop so its connection pool is
  released. One wiring snag worth noting for the article: the Koin `onClose` release callback would
  not resolve as a bare infix on the classic-DSL `single { }` (type inference picked the wrong
  `onClose` overload); moving it inside `withOptions { onClose { it?.close() } }` with an explicit
  `single<BedrockRuntimeClient>(...)` type resolved it cleanly. Finalizing this binding also compiled
  the `api` module fresh, confirming the composition root ties the handler to the real engine.

### Spec 09 frontend: exam session (task 3.2)

- The backend `DifficultyLevel` accepts only FOUNDATIONAL, ASSOCIATE, PROFESSIONAL and EXPERT. A level typed
  under "Other…" is therefore never sent as `targetDifficulty`; it is appended to `styleGuidelines` as
  `Target level: <text>.` and counts towards that field's 10000-character limit.
- The exam session is stored apart from the question draft (`qd.examSession` vs `qd.draft`), so it survives a
  send (the next question keeps it) and is removed on sign-out.
- Presets are copied from the approved prototypes' `PRESETS` table (six AWS exams, name/code/level only), and a
  test asserts the list matches. Presets carry no exam rules.
- Measured: 372 Vitest and 37 local Playwright integration tests passing after the task.

### Spec 09 frontend: entry skins (task 3.4)

- The native radio/checkbox sits above its drawn marker (`z-index: 1`), so the Mad Scientist vials and the
  Professional ticks stay real, keyboard-operable inputs. Playwright could not click the tick until this was added.
- On phones `main` was raised to `z-index: 2`: the page footer shared `z-index: 1` with it and drew over the
  fixed Submit bar, so in Containment the button could not be tapped. Found by the 390 px Playwright test.
- Arrows live in the lexicon words only; the CSS `::before`/`::after` arrows that doubled them were removed.
- Contrast: several prototype colours failed AA and were darkened (e.g. Mad Scientist borders 1.6 to 3.7,
  Professional hints 3.3 to 5.0). Ratios are recorded in `src/entry/entry.css`.
- Measured: Vitest 430/430 on two runs, local Playwright integration 43/43 after the task.

### Spec 09 frontend: progress (task 4.1)

- The prototypes fill the jar, flask and progress bar on a 4–6 s timer. The app does not: the backend reports
  only ACCEPTED, RUNNING, COMPLETED and FAILED, so the picture moves one fixed step per reported status and the
  only clock is a counter labelled "Elapsed". A timed fill would show progress nobody measured.
- ACCEPTED stays "waiting"; the run stage only lights up when the backend says RUNNING.
- The status from the start call's 202 is kept apart from polled status, so the 401 handling never treats a
  start as a status read.
- Measured: Vitest 476/476, local Playwright integration 47/47 after the task.

### Spec 09 frontend: results view model (task 4.2)

- `toResultsView` is pure and word-free; the verdict and every enum pass through as `{code, raw}`, and an
  unknown value becomes `unknown` with the raw value kept. The UI never recomputes or upgrades a verdict.
- A confidence of 0.5 or more (`HIGH_CONFIDENCE` in `ReviewReport.kt`) is withheld when the evidence basis is
  `INSUFFICIENT_BASIS` or unknown. Citations are exactly `proposal.citations`.
- Key change: true only when the set of correct option ids differs between original and proposal.
- A kill-switch run returns COMPLETED with no report, so the API carries nothing that says "feature
  unavailable"; the view reports only that no report came back.
- Measured: Vitest 498/498 after the task.

### Spec 09 frontend: results screen (task 4.3)

- Results are four tabs (Overview, Findings, Fix, Evidence) under a hero and an optional key-change card. All
  panels stay mounted and inactive ones are `hidden`, so a theme switch (and its scare) keeps the open tab and
  the open findings.
- The Mad Scientist flasks are decorative SVG (`aria-hidden`); the verdict is always a text badge too, and an
  unknown value is shown raw in plain type with no themed tone.
- Contrast fix: the Mad Scientist hero glow lightened the background, dropping hint text to 3.9:1 and fact codes
  to 3.7:1; both now use `#c2b3dc` (6.1 and 5.1). Professional's lowest is 4.5:1 (alert note on grey).
- Measured: Vitest 554/554 on two runs, local Playwright integration 50/50 after the task.

### Spec 09 frontend: copy and next question (task 4.4)

- "Copy corrected question" always copies the complete proposal, never the original, with no ids, citations or
  verdicts. For a verdict other than REPAIRED the copy still works, but a visible note linked by
  `aria-describedby` says the fix is not proven (wording chosen during the task; the design did not specify it).
- "Next question" clears the question and the remembered inspection but keeps `qd.examSession`.
- Measured: Vitest 576/576, local Playwright integration 51/51; the Playwright test reads the real clipboard back.

### Spec 09 frontend: narrator route (task 5.1)

- `POST /api/narrate` accepts only `{ inspectionId, theme }`; any other field is a 400, so the browser can never
  send text, a model or parameters. `pro` is refused, so Professional is never narrated.
- The report is fetched server-side on every request, and the cache key is (inspection id, theme, SHA-256 of the
  report): a cached narration is served only for the exact report it was made from.
- Limits (configured defaults, not measured): 30 narrations per user per hour counting real model calls only
  (cache hits are free, so theme switching does not burn the shared judges account), cache 200 entries / 6 h,
  Nova Pro `eu.amazon.nova-pro-v1:0`, max tokens 4000, 25 s whole-call timeout, at most one retry.
- Open check C1: Amplify Gen 3 cuts a server request at 60 s. Report GET (15 s) + model call (25 s) is bounded at
  40 s, and the server lowers the narrator timeout so the two never pass 50 s; the browser gives up at 55 s and keeps
  the original wording. One route, no split. Nova Pro latency itself is not measured yet.
- Kill switch off, or no model wired: 503 with zero fetches and zero model calls. A model failure still answers
  200 with the original wording, and a full fallback is not cached.
- Open: Bedrock IAM (task 5.3) and the Amplify route time limit vs the 25 s timeout (task 5.4).
- Measured: Vitest 603/603 after the task, with the model port faked (no Bedrock calls).

### Spec 09 frontend: narration in the results (task 5.2)

- Narrated text replaces only slots that carry a `data-narration-id`; the question, options, corrected question,
  verdicts, codes and ids are never narrated, and the view model is unchanged.
- Professional, the flag off (or unreadable), or a report not yet COMPLETED: no narrate request at all.
- "Show original wording" restores the exact original text; every failure (409, 503, 429, 5xx, all items fell
  back) shows the original wording with a plain note.
- The local Playwright server runs with `QD_NARRATOR_ENABLED=false` because there is no model locally; the
  narrator suite turns the flag on in the browser with `page.route`.
- Measured: Vitest 626/626, local Playwright integration 54/54 after the task.

### Spec 09 frontend: narrator IAM (task 5.3)

- The grant is on the Amplify environment role, because `server/bedrockComplete.ts` uses
  `fromNodeProviderChain()`; the invoker role keeps only `execute-api:Invoke`.
- Two statements, `bedrock:InvokeModel` only: one on the `eu.amazon.nova-pro-v1:0` profile ARN, one on the
  `amazon.nova-pro-v1:0` model ARNs the profile routes to (eu-west-3, eu-west-1, eu-central-1, eu-north-1),
  conditioned on `bedrock:InferenceProfileArn` so the model is reachable only through that profile. The region
  list is read from `get-inference-profile` at run time.
- Access Analyzer `validate-policy`: 0 findings. Applied to preview by the owner; verified with
  `get-role-policy` (8 statements: the 6 baseline plus `NarratorInferenceProfile`, `NarratorNovaProViaProfile`).

### Spec 09 frontend: integration suite (task 6.2)

- Browser word scan per theme over every screen, with a positive control; question and options checked
  verbatim with `innerText` so CSS upper-casing would be caught (Req 7.3).
- Permanent contrast check per theme on the exam and results screens (computed colours only). Tightest:
  Containment 5.0, Mad Scientist 4.95, Professional 4.51 (needs 4.5). One miss found and fixed (4.49:1 hint).
- WebKit (opt-in project): 21/29; the 8 failures are focus checks. Possible Safari gap: focus is not returned
  to the theme switch button after a scare.
- Measured: Vitest 640/640; local Playwright Chromium 64/64 on two runs.

### Spec 09 frontend: preview deploy (task 6.3)

- Kiro's command guard blocked `aws amplifygen3 deploy --env preview`; the owner ran it. `env get` then showed
  active deployment `0rr5esyuef`, status SUCCEEDED.
- Post-deploy HTTP checks could not run from this machine: the local network's Fortinet FortiGuard DNS filter
  resolves `*.amplify.app` to its block page (208.91.112.55) and intercepts TLS even when the real CloudFront
  address is used. The checks need another network. Not a deployment fault.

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

3. **Install Powers via the Powers panel** (UI-only; no install tool). Four powers total — see the
   "Powers to install" section below for exact steps, sources, cost, and AWS-access notes.

4. **Enable Memory** — DONE (enabled in "use and learn" mode; see the Memory section above).

AWS profile/region confirmed available: profile `default`, region `eu-west-1` (matches steering).

## Powers to install (4 total)

Install all via the Powers panel: `action=configure` (or click the Powers icon in the sidebar) → "Add
Custom Power". There is no agent install tool; this is UI-only. Install only from trusted sources —
there was a Kiro CVE where a malicious repo could repoint the Powers registry, so be on a patched Kiro.

Final chosen set — six powers:

| # | Power | Source | Cost | AWS access | Why |
|---|-------|--------|------|------------|-----|
| 1 | kotlin-sam-least-privilege (our own) | Local dir: `powers/kotlin-sam-least-privilege` (not in any registry) | free | none | Kotlin→SAM least-privilege IAM review |
| 2 | aws-serverless-kiro-power (Gunnar Grosch) | Powers **registry** if present, else GitHub gunnargrosch/aws-serverless-kiro-power | free | none to install | Lambda / SAM / API Gateway serverless dev |
| 3 | AWS SAM Kiro Power (official) | Powers **registry** (search "SAM") | free | none to install | SAM template authoring + `sam` workflows |
| 4 | power-builder | already installed | free | none | building/maintaining our own powers (used to scaffold #1) |
| 5 | AWS Security Agent (AWS Continuum) | Powers **registry** (install from registry, not GitHub) | **BILLS PER SCAN** | yes — scans run against your AWS account | Milestone code + design security scans (NOT the "AWS Security Analyzer", which audits deployed resources — deferred to Stage 2+) |
| 6 | Postman | already installed | free | none | Installed, but NOT used for this project's API testing — do NOT document in the Kiroween write-up |

Prefer the registry over a GitHub URL whenever the power is listed there — it is the Kiro-vetted source
and avoids the untrusted-repo registry-repoint CVE. Only #1 must come from the local directory.
Note: chose **AWS Security Agent** (scans source code + design docs, pre-deploy) over **AWS Security
Analyzer** (audits deployed AWS resources) — the latter is a Stage 2+ posture concern once there is
stateful infra to audit.

Steps for each:
1. Open Powers panel (`action=configure` or the Powers sidebar icon).
2. Click "Add Custom Power".
3. For #1 choose "Local Directory" and paste the absolute path
   `/Users/e.maslova/Kiro/question-doctor/powers/kotlin-sam-least-privilege`.
   For #2–#4 add from the registry/repo source in the table.
4. Confirm it appears under "Installed Powers" as Active.

Also required for the `aws-docs` MCP server (separate from powers): install `uv`/`uvx` so
`uvx awslabs.aws-documentation-mcp-server@latest` can run. VERIFIED `uvx` is currently MISSING on this
machine — install `uv` first: `curl -LsSf https://astral.sh/uv/install.sh | sh`.

### AWS Agent Toolkit — setup DONE (what the agent did vs. what is left for the user)

Status: the Agent Toolkit MCP (`aws-mcp`) is installed and verified working.

Done by the agent (all non-interactive, verified):
1. Installed `uv`/`uvx` (`curl -LsSf https://astral.sh/uv/install.sh | sh`).
2. Installed the official AWS CLI v2.40.3 to `~/.local/bin` (`curl -fsSL
   https://awscli.amazonaws.com/v2/install.sh | bash`). The pre-existing Homebrew CLI (2.34.56) lacked
   the `agent-toolkit` subcommand — that was the whole blocker. `~/.local/bin` is on PATH in `~/.zshrc`
   (already present), so new shells resolve the right CLI.
3. Ran the wizard non-interactively: `aws configure agent-toolkit --yes --region us-east-1 --profile
   default` (exit 0). It installed 25 AWS skills into `~/.kiro/skills` and wrote the `aws-mcp` entry
   into the USER-level `~/.kiro/settings/mcp.json`.
4. Verified: `aws agent-toolkit list-available-skills` returns the catalog, and `uvx
   mcp-proxy-for-aws@latest --help` resolves/runs (75 pkgs installed) — the server launches.

The real `aws-mcp` entry (written by the toolkit, confirming the earlier review comment's format):
`uvx mcp-proxy-for-aws@latest https://aws-mcp.us-east-1.api.aws/mcp --metadata INSTALL_SOURCE=aws-cli`.
NOTE: the us-east-1 endpoint is the toolkit *service* location, NOT the resource region — Lambda/Bedrock
stay eu-west-1, no steering conflict.

Earlier belief corrected: I had said the toolkit couldn't be installed and that the npx entry was
"wrong shape to guess." Reality: the blocker was purely PATH (Homebrew CLI shadowing the toolkit CLI),
and the toolkit's real entry is exactly the `mcp-proxy-for-aws` launcher.

Left for the user (both are `.kiro/settings/` edits — agent is permission-denied):
- WORKSPACE `question-doctor/.kiro/settings/mcp.json`: DELETE the dead `aws` (npx
  `@anthropic/agent-toolkit-for-aws` — 404 package) entry; keep `aws-docs`. The toolkit wrote to the
  USER-level file, so the workspace dead entry is still there.
- Optional, USER `~/.kiro/settings/mcp.json`: add `"env": { "AWS_MCP_PROXY_PROFILES": "default" }` to
  the `aws-mcp` entry to pin the profile explicitly (it currently falls back to `default`, which is your
  working static-key profile, so it likely works as-is).

Credentials note: you wanted to switch to the recommended SSO (`aws login`), but `aws login` is not
available for this account (errors), and the toolkit authenticates fine via the existing static-key
`default` profile — so SSO is not required here.

Step 7 (AWS rules into `.kiro/steering/`) was NOT performed — review before adding always-on AWS
steering (keep steering lean).

### AWS Security Agent — cost-gated usage (power #4)

- **Do NOT tie it to deploys** (deploys are frequent; the scan bills per run). Run it when the
  **security surface** changes, not on every deploy.
- The `security-scan-advisor` hook (PostFileSave on `template.yaml` + handler/api files) watches for
  surface changes and, when it sees one, explains why and **asks for approval** before any scan —
  it never scans on its own.
- Recommended milestones:
  1. **One code scan** once the `ReviewHandler` + SAM IAM are implemented and the build is green
     (highest value: real IAM/endpoint/input surface, cheapest to fix). If you pay for only one, this.
  2. *(optional)* **Threat-model scan of the design doc** once the Stage 1 design exists (different
     scan type; good breadth for the write-up).
  3. *(optional)* **Differential scan** right before going public / submitting (cheap final gate on
     what changed).
- Record each scan's real findings here (what it caught, what was fixed) — that is the honest material
  for the article's layered-security section.

## Useful references

- Kiro real-project lessons (lean steering, `.kiroignore`, narrow hooks, Auto model, story-sized
  features): https://builder.aws.com/content/3K6miOMYmYwrUz4TudaPcMOtqKs/kiro-in-a-real-project-things-i-wish-i-knew-before-i-started
- Testing AI apps / evals & judge calibration: https://builder.aws.com/content/3KfiN7tGSyq1cAznvcG1d8Hhg3t/testing-production-ai-applications-on-aws

## Known gaps / TODO in the implementation

- `BedrockReviewAdapter.assess` — implemented (Converse invocation, output-schema validation, bounded
  self-correction, size caps, kill switch, fail-safe) and now wired into `reviewModule` as the real
  `AiReviewPort` binding.
- Deterministic structural validation — implemented: `QuestionStructure.validate` (domain,
  Bedrock-free) collecting all violations, with the use-case short-circuit in place.
- Tests — the `reviewModule` wiring example test (task 10.2) is still pending; several adapter
  property tests (tasks 9.5–9.11) remain to be written.

## Prompt rendering — omit-don't-default, fencing, positional reference ids (section 5/6)
- `PromptBuilderService.render(dimension, question)` returns a `RenderedPrompt(system, user)`. A
  successfully returned prompt is the hard precondition the adapter relies on before any Bedrock call —
  rendering performs no interpretation of supplied content.
- **Omit, don't default (Req 3.1):** every exam-context placeholder sits alone on its line in the
  template. A supplied field renders as a full labelled line (`Exam name: …`); an unsupplied field
  renders as an empty string, and the blank line it leaves is collapsed away — so there are never empty
  `Exam name:` / `Exam code:` stubs. Context blocks are conditional, not a fixed skeleton with holes.
- **Evidence-based reference handling (Req 4.1/4.2):** `referenceMaterial` entries get positional ids
  `ref-1, ref-2, …` in supplied order, rendered as `[ref-N] <text>`, and truncated to the first
  `maxReferenceEntries` (server-owned config) with ids staying positional over the retained set. These
  positional ids are the only identifiers the model is told it may cite.
- **Prompt-injection defence (Req 8.3/8.4):** supplied reference material and style guidelines are
  rendered inside the `<<<BEGIN …>>> / <<<END …>>>` data fences the system prompt declares as untrusted
  data. The builder fences but never obeys supplied content.
