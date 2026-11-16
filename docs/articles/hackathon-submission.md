# QuestionDoctor — Serverless AI Exam-Question Reviewer

**Hackathon submission write-up.** Built with Kotlin + Amazon Bedrock on fully serverless AWS, with
**no servers and no deployment pipeline to manage** — deployed by hand with AWS SAM.

> Fill-in markers: everything in **{{ }}** is for you to replace (the demo link and the solution-design
> image). Everything else is drawn from the real, deployed build.

---

## 1. The problem and what the build does

AI question generators (and human authors) produce exam questions that can be factually wrong,
ambiguous, too easy or too hard for the target exam, or built around weak distractors. A generator
grading its own output is not an independent check.

**QuestionDoctor is a second opinion on an exam question.** You submit a question (stem, options, the
marked answer, optional exam context); it returns a structured, per-dimension review:

- **Factual correctness** — is the marked answer actually right, are the "wrong" options genuinely wrong
- **Clarity & ambiguity** — is the stem unambiguous, free of unintended give-aways
- **Answer & distractor quality** — are the distractors plausible, or does one overlap the answer
- **Difficulty appropriateness** — too easy / appropriate / too hard, with depth-of-knowledge
- **Exam-style alignment** — wording, scenario style, fit to the requested format
- **Learning-objective alignment** — *only when an objective is supplied*
- **Reference-material support** — *only when reference docs are supplied*

Each assessment carries a **verdict, explanation, confidence, actionable suggestions, and an evidence
basis** (`SUPPLIED_GUIDELINES` vs `MODEL_KNOWLEDGE` vs `INSUFFICIENT_BASIS`) so a consumer can tell a
guideline-grounded judgment from a model-knowledge one. Dimensions are independent — one verdict never
silently drives another. The service is **stateless**: it reviews the submitted question and returns a
report; it stores nothing.

## 2. Serverless AWS services and how they connect

A single request path, nothing to babysit, scales to zero when idle:

**Caller → Amazon API Gateway → AWS Lambda → Amazon Bedrock**, with Amazon CloudWatch for logs.

- **Amazon API Gateway (REST)** — the endpoint `POST /v1/reviews`. Protected by **IAM (SigV4) auth** and
  request throttling. Returns the uniform `{"error": "..."}` shape on 403/413/429.
- **AWS Lambda** — the review function. **Kotlin/JVM 25 on ARM64 (Graviton)** with **SnapStart** for fast
  cold starts. Clean-architecture code: validates the request, runs the per-dimension review, maps the
  result to a `ReviewReport`. Least-privilege IAM role (Bedrock invoke scoped to the specific model).
- **Amazon Bedrock** — the AI review itself, via the **Converse API** against **Amazon Nova Pro** (an EU
  cross-region inference profile). One structured prompt per review dimension; output validated against
  a JSON schema with bounded self-correction, and a fail-safe `INSUFFICIENT_BASIS` verdict if the model
  call fails (so a Bedrock error never aborts the report).
- **Amazon CloudWatch Logs** — content-free structured logs (ids, dimension names, verdicts, metrics —
  never the submitted question text), with explicit retention.

**No DynamoDB / S3 / Step Functions** — Stage 1 is deliberately stateless, so there is no data store or
orchestration to manage. (Those are natural extensions if persistence or multi-step workflows are added
later.)

### Solution-design diagram

{{ SOLUTION_DESIGN_DIAGRAM — paste your drawing here (API Gateway → Lambda → Bedrock, with CloudWatch).
Save the image to docs/architecture/solution-design.png and embed it:
![QuestionDoctor solution design](../architecture/solution-design.png) }}

> Minimum the diagram should show: Caller → API Gateway (IAM auth) → Lambda (Kotlin, ARM64, SnapStart)
> → Amazon Bedrock (Converse / Nova Pro), with Lambda → CloudWatch Logs, all in eu-west-1. Stateless:
> no database.

## 3. At least one serverless service, no servers / no pipeline to manage

- **Serverless compute:** AWS Lambda (scales to zero; no instances to patch or capacity-plan).
- **Serverless endpoint:** Amazon API Gateway.
- **Serverless AI:** Amazon Bedrock (fully managed model access — no model infrastructure).
- **No deployment pipeline:** infrastructure is **AWS SAM**, deployed manually from a laptop
  (`./deploy.sh` → `sam deploy`). There is no CI/CD to stand up or maintain — reproducible from one
  template and one command.

**Reusable pattern (AWS SAM):** the whole stack is one `deployment/aws/sam/template.yaml` — the REST API
with `DefaultAuthorizer: AWS_IAM` + stage-level throttling, the ARM64/SnapStart Lambda, a least-privilege
`bedrock:InvokeModel` policy scoped to the Nova Pro model family, and CloudWatch log retention. Deploy
with `sam deploy`; smoke-test with `scripts/post-deploy-test.sh`.

## 4. Demo (end-to-end, under 3 minutes)

{{ DEMO_VIDEO_LINK — paste your public YouTube/Vimeo link here }}

**What the demo shows (a real "review → revise → pass" loop against the live API):**

1. **A flawed question caught.** We open a real AWS Certified AI Practitioner (AIF-C01) question whose
   option *b* quietly rephrases the correct answer, and submit it with a signed `curl` to the live
   `POST /v1/reviews`. QuestionDoctor returns **CONCERNS** on clarity and on answer-&-distractor quality,
   pinpointing the overlapping distractor — with a concrete suggestion to fix it.
2. **Revise, review again.** We fix the overlap but leave a weak (implausible) distractor. The next
   review clears the earlier concerns and returns **one** remaining concern on distractor quality —
   visible progress.
3. **A clean pass.** We replace the weak distractor with a plausible one. The final review comes back
   **all green** (PASS / APPROPRIATE across every dimension).

It also shows the security posture live: an **unsigned** request to the same endpoint is rejected with
**HTTP 403** (IAM enforced). Credentials are handled as shell variables and never shown on screen.

> Narration cue: emphasise that each revision is driven by the service's *own* feedback, and that the
> evidence basis is labelled honestly (model knowledge vs supplied guidelines).

## 5. How it maps to the judging criteria

- **Technical innovation & originality** — reviews not just "is the answer right" but "is this the right
  question for this exam," across independent dimensions, with an honest evidence basis; serverless
  Bedrock Converse with schema-validated output and bounded self-correction.
- **Craft & execution** — clean architecture (domain / application / infra), least-privilege IAM,
  SnapStart on ARM64, a fail-safe review path, and a post-deploy smoke test that asserts the review
  actually ran (not just HTTP 200). Property-based tests across the engine.
- **Usefulness & impact** — any team generating or authoring exam questions can drop this in as an
  independent reviewer; the SAM template is a reusable one-command pattern.
- **Creativity & storytelling** — the demo tells a review→revise→pass story on real exam content, and
  this write-up + the diagram make the request/data flow easy to follow.

---

### Build facts (for the submission form)

- **Language/runtime:** Kotlin / JVM 25, AWS Lambda ARM64 (Graviton), SnapStart
- **AI:** Amazon Bedrock, Converse API, Amazon Nova Pro (EU cross-region inference profile)
- **Edge:** Amazon API Gateway REST, IAM (SigV4) auth + throttling
- **IaC:** AWS SAM (manual `sam deploy` — no pipeline)
- **Region:** eu-west-1
- **State:** stateless (no database/storage)
- **Endpoint:** `POST /v1/reviews`
