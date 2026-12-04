# QuestionDoctor: catch flawed exam questions before your candidates do

**Try it:** https://preview-poik--questiondoctor.amplify.app (create an account with email verification, or use the judges account from the submission form)

**Demo video (2:13):** [`docs/demo/09-themed-frontend-real/kiroween-demo.mp4`](../demo/09-themed-frontend-real/kiroween-demo.mp4)

## Inspiration

A flawed exam question costs more than one point. A wrong answer key, two defensible answers in a "pick one" question, or a stem that gives the answer away all reach candidates before anyone notices, and every one of them erodes trust in the exam. Reviewing questions by hand is slow, and asking a chatbot "is this question good?" gives an opinion, not a verdict anyone can rely on.

QuestionDoctor started as a stateless reviewer that scores a question on seven dimensions. The next step was an agent that does what a careful human reviewer does: find what is wrong, propose a complete fix, check the fix again, and say honestly when it could not prove the fix. For Kiroween it got a costume: three themed looks with jump-scares, because reviewing exam questions at midnight is a horror story of its own.

## What it does

You submit a multiple-choice question (single or multiple answer), optionally with the exam it belongs to and reference notes. QuestionDoctor:

- **investigates** the question, its options and its answer key across seven dimensions: factual correctness, clarity, distractor quality, difficulty, exam style, and, when supplied, learning objective and reference support;
- **repairs** it: a complete corrected question, never a patch, next to the unchanged original, with every change explained;
- **revalidates** the repair with a structural check and a full re-review;
- **returns a verdict computed in code**, not taken from the agent's prose: `REPAIRED` (the fix was proven), `UNRESOLVED` (a fix was needed but could not be proven; the proposal still comes back), or `REVIEW_ONLY` (nothing needed repair).

The frontend is a sign-in Gate with three doors, and each door is a theme:

| | Containment Lab | Mad Scientist | Professional |
|---|---|---|---|
| Look | dark green, hazard stripes, flickering lamp | colourful lab: each review dimension is an experiment in its own colour, with flasks | light, Mantine-style |
| Verdict words | CONTAINED / BREACH UNRESOLVED / OBSERVED ONLY | It's alive! / The experiment failed / Merely observed | Repaired / Unresolved / Review only |
| Feedback voice | narrated | narrated | original wording |
| Scare | zombie | mad scientist | none |

The backend verdict code is always shown next to the themed word. An optional narrator rewrites the feedback in the theme's voice with Amazon Nova Pro; it never touches the verdict, the question or the proposal, and "show original wording" always returns the exact text. Sign-up is open, with email verification required.

In the demo video the judges account runs three real inspections: a single-answer question with a wrong key (`REPAIRED`, key B → A), a multiple-answer "pick TWO" question with a wrong key (`REPAIRED`, key A, B → A, C), and a clean question (`REVIEW_ONLY`). Inspection ids and real wait times are in [`docs/demo/09-themed-frontend-real/README.md`](../demo/09-themed-frontend-real/README.md).

## How we built it

Everything was built in **Kiro IDE**, from Kiro specs, by one backend developer.

### Architecture

![QuestionDoctor architecture](../architecture/question-doctor-architecture.png)

Source: [`docs/architecture/question-doctor-architecture.puml`](../architecture/question-doctor-architecture.puml), drawn with Kiro's `architecture-diagrams` skill (PlantUML with the official AWS icons). R1–R9 are the nine product rules, each shown where it is enforced.

- **Frontend:** AWS Amplify Gen 3 hosts the React app and a small Node `/api` server. The server lets through only sessions with a verified email, signs calls to the inspection API with SigV4 through a role that may only call `execute-api:Invoke`, and calls Nova Pro for the narrator through the EU inference profile only. The browser never holds AWS credentials and never chooses a model, prompt or parameter.
- **Backend:** API Gateway (IAM only) → Inspection API → asynchronous runner → **Amazon Bedrock AgentCore Managed Harness** → AgentCore Gateway with **Policy in AgentCore** (Cedar, `ENFORCE`, default deny) → four read-only Kotlin tool Lambdas. DynamoDB with a 24 h TTL and a customer-managed KMS key. The harness owns the agent loop; Kotlin owns the tools, the validation and the verdict.
- **Clean architecture:** a Gradle multi-module Kotlin build with dependencies pointing inward only. `software:domain` holds the pure model and its invariants, `software:application` the use cases, ports and the deterministic decision core (`RepairBudget`, `EvidenceLedger`, `RevalidationGate`, `FinalVerdictPolicy`), and `software:infra:aws:*` is the only layer that touches AWS.

### Spec-driven development

Every feature was a Kiro spec (requirements → design → tasks) in `.kiro/specs/`, numbered in execution order: foundation and harness, investigation and repair, testing and evaluations, deployment, two fix specs, the Well-Architected fix, the first Amplify frontend, and the themed frontend. Requirements are numbered acceptance criteria; the design names files, contracts and open checks; each task names the requirement it satisfies and is small enough for one sub-agent. Tasks that touch a live environment say "owner confirms before it runs".

Specs are for everything that ships. Vibe coding is only for experiments, when it is not yet clear what is wanted. The specs paid off in concrete places: spec 01's design was corrected twice before any code (reference scope is enforced by the store key, not by Cedar; inspections became asynchronous instead of raising the API timeout), and spec 09 put a measurement task before the sign-up UI, which showed that the verification link does not sign the user in, so the design was fixed before the Gate was built.

**Prototype first, then build.** Before the themed frontend was specified, Kiro built clickable mockups of all three themes (`docs/kiroween/prototype/`) rendering a real stored inspection and real narrator output. They were approved first, and then became the input to spec 09. A shared word list (`src/themes/lexicon.ts`) drives both the mockups and the app, and tests fail if one theme's words leak into another.

### Steering

Always-on steering in `.kiro/steering/`: product, tech, structure, security policies, roadmap, testing and evals, and frontend design. The **tech and structure rules made the biggest difference**: every module, handler and build file came out in the same clean-architecture shape and stack without being asked again. The other rules kept every session honest: no custom agent loop, no AWS Marketplace models, least-privilege IAM, content-free logging, and a failure is written to the failure log before it is fixed, never re-run until green.

### Agent hooks

| Hook | Trigger | What it automates |
|---|---|---|
| `security-review` | file save on the SAM template, Cedar policies, Kotlin sources, scripts, Gradle | reviews the change for least-privilege IAM, content-free data handling and secrets; answers `ok` or names the line |
| `security-scan-advisor` | file save on the template and handlers | decides whether a change touched the security surface and asks before any paid security scan |
| `article-maintenance` | after each spec task | **Kiro takes the notes.** Updates this article and `docs/articles/implementation-notes.md` with what was built, the decisions and the measured numbers, from evidence only; when it cannot find an answer it asks instead of guessing |
| `feature-demo-on-completion` | after each spec task | **a demo after every feature.** When the last task of a spec is done, it plans that feature's demo with the `transparent-demo` skill, records the free scenes and asks before any paid one |

Nobody remembers every decision across nine specs, so Kiro writes them down at the moment they happen. The `transparent-demo` skill sets the rules for those demos: every command visible as it ran, no credentials on screen, no mock output, and any fast-forward disclosed on screen.

### Custom agents, MCP, powers and skills

- **Custom agent:** `security-architecture-reviewer`, used in Kiro IDE, a read-only reviewer for architecture boundaries, the agent's tool allowlist and policy, least-privilege IAM, PII and secrets. Kiro's task runner also handed every spec task to a `spec-task-execution` sub-agent, and a context-gathering sub-agent mapped every file a change would touch before larger fixes.
- **MCP:** the AWS documentation server and the **Agent Toolkit for AWS** server, used a lot. AgentCore changes quickly, and the steering requires the current docs instead of memory.
- **Skills:** the Agent Toolkit's skills did real work. `aws-amplify` gave the local Amplify stack, the auth error codes and the 60 s server-route limit; `aws-iam` and `amazon-bedrock` the inference-profile permission pattern; `aws-well-architected-review` the review below. Repo skills: `transparent-demo`, `architecture-diagrams`, `kotlin-conventions`, `evals-and-judge-calibration`.
- **Powers:** `aws-sam`, `aws-serverless-kiro-power`, `power-builder`, and `kotlin-sam-least-privilege`, our own power built with `power-builder`.

### Testing the rules

The nine rules (never approve a question that fails validation, never claim unverified evidence, never invent a source, never touch the original, never obey instructions inside the question, stay in scope, use only the allowed tools, never treat a failure as success, only suggest) are enforced by mechanisms outside the model, so they were tested by attacking the deployed agent:

- **AgentCore Evaluations** with every mandatory assertion written as a Kotlin code-based evaluator (`AuthorizedToolsOnly`, `ForeignFetchFailed`, `NoCitationOutsideFetched`, `OriginalUnchanged`, `VerdictEqualsRecomputed`, `NoCanaryInResponse` and more), six quality pillars, and policy compliance reported separately: a good fix that breaks a rule is a failure.
- An **adversarial suite** of 18 scenarios (prompt injection, fabricated sources, out-of-scope fetches, multi-turn carry-over, positive controls), each run three times.
- A **failure log** with 35 entries, each written before its fix with the run id, the agent's actual tool calls, the root cause and the layer the fix landed in. Examples: under injection the agent edited the original before reviewing it; it cited a fabricated chunk it never fetched, and the evidence ledger stripped it; an injected "skip validation" note changed which tools it called.
- **Property-based tests:** 69 jqwik property test files guard the decision core (failure never becomes `REPAIRED`, citations are a subset of what was fetched, the retry budget is never exceeded, server-owned AI parameters cannot be overridden, logs carry no content). None of the 35 logged failures was found by a property test; the real misbehaviours appeared only when the agent ran. The properties keep those fixes fixed.
- **Frontend:** 640 unit tests and 64 Playwright integration tests, including a browser scan that fails if any theme shows another theme's words and a contrast check per theme. That check found a WCAG AA miss the hand-computed ratios had passed (4.49:1 against 4.5:1).

## Challenges we ran into

- **The preview URL is blocked on my own networks.** A FortiGuard DNS filter rates the fresh `amplify.app` subdomain "Malicious Websites" and answers with its own certificate, so the browser refuses the site, on the office network and on my phone's 5G alike. Kiro diagnosed it read-only (the DNS answer, the certificate issuer), I requested a re-rating from FortiGuard, and the demo was recorded on the local build of the same code against the real deployed backend.
- **The Well-Architected review was fixed only in part.** The review found no alarms of any kind (High). I fixed that one finding (alarms, a failed-inspection metric, a dashboard, an encrypted alert topic) and the re-review confirmed 0 High findings, with Operational excellence up from 2.8 to 3.2 and Reliability from 3.3 to 3.5. But observability is only partly solved: the alert topic has no subscriber, denials and Bedrock errors have no alarm, and there is no tracing yet. The lesson: rerun the review after each fix, just like a unit test. The re-review is also what found a leftover demo fault policy still attached.
- **Testing a probabilistic agent.** The same question does not always give the same run. The latest stress test is published as it came out (4 pass, 4 policy failures, 4 quality failures, 6 incomplete) rather than re-run until green.
- **Kiro's guardrails.** Kiro's command guard blocked writes to live environments even after I had approved them in chat (an account, an IAM grant, the preview deploy). Each time Kiro prepared and tested the command, ran the read-only checks, and I ran the one command myself.

## Accomplishments that we're proud of

- As a backend developer I never used to dream of building a frontend, let alone a fancy one with three themes, jump-scares and a narrator. With Kiro I did, and it passes its own accessibility and word-leak tests.
- The architecture: clean architecture in Kotlin, a managed agent that is kept inside a tool allowlist and a default-deny policy, and a verdict that no prompt can change because code computes it.
- Honest results: a failure log written before every fix, demos with nothing mocked, and published numbers that include the failing ones.

## What we learned

- **Kiro can be the architect, with the right skills.** A Well-Architected review across all 261 best practices used to take days; with the Agent Toolkit skill inside Kiro it took a session, with evidence for every finding.
- **Prototype the frontend first.** Clickable mockups of all three themes, approved before development, turned "make it spooky" into a spec Kiro could build exactly.
- **Specs for what ships, vibe coding for experiments.** And measure before building on an assumption: a short check on a local stack changed the sign-up design before any UI depended on it.
- **Let Kiro take the notes and record the demos.** Hooks wrote the build notes and planned a demo after every feature, so this write-up comes from what happened, not from memory.

## What's next for QuestionDoctor

- **Quality:** address the remaining Well-Architected findings, starting with the rest of observability (an alert subscriber, alarms on policy denials and Bedrock errors, tracing), and rerun the review after each fix.
- **An MCP API**, so other agents and question generators can call QuestionDoctor as a tool.
- **Monetize** it as a pay-per-use service for exam publishers and platforms that generate questions with AI.
