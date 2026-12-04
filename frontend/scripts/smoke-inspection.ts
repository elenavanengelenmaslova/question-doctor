/**
 * Backend smoke test for the inspection API, signed with SigV4 by the same signer the /api proxy
 * uses (credentials from the default AWS provider chain; never printed). One real inspection:
 * costs one agent run on Bedrock.
 *
 *   QD_API_BASE_URL=<stage url> npx tsx scripts/smoke-inspection.ts [question.json]
 *
 * Prints only ids, statuses, verdicts, counts and timings — never question text or model output.
 * Exit 0 only when the inspection reaches COMPLETED with a verdict and a review of the original.
 */
import { readFileSync } from "node:fs";
import { signedUpstream } from "../server/signer.js";

const base = process.env.QD_API_BASE_URL;
if (!base) {
  console.error("Set QD_API_BASE_URL");
  process.exit(2);
}
const file = process.argv[2] ?? "../scripts/demo-inspections/01-wrong-answer-key.json";
const call = signedUpstream(base, process.env.QD_API_REGION ?? "eu-west-1", 20_000);
const started = Date.now();
const secs = () => `${Math.round((Date.now() - started) / 1000)}s`;

const accepted = await call({ method: "POST", path: "/v1/inspections", body: readFileSync(file, "utf8") });
console.log(`POST /v1/inspections -> ${accepted.status}`);
if (accepted.status !== 202) {
  console.log(`error body: ${accepted.body.slice(0, 200)}`);
  process.exit(1);
}
const { inspectionId } = JSON.parse(accepted.body) as { inspectionId: string };
console.log(`inspectionId ${inspectionId}`);

for (;;) {
  await new Promise((r) => setTimeout(r, 4000));
  const r = await call({ method: "GET", path: `/v1/inspections/${inspectionId}` });
  if (r.status !== 200) {
    console.log(`GET -> ${r.status} after ${secs()}`);
    process.exit(1);
  }
  const s = JSON.parse(r.body);
  if (s.status === "COMPLETED" || s.status === "FAILED") {
    const rep = s.report ?? {};
    const verdicts = (rep.review?.assessments ?? []).map(
      (a: { dimension: string; verdict: string }) => `${a.dimension}=${a.verdict}`,
    );
    console.log(
      `status ${s.status} after ${secs()} stopReason=${s.stopReason ?? "-"} failureReason=${s.failureReason ?? "-"}`,
    );
    console.log(
      `verdict ${rep.verdict ?? "-"} attempts=${rep.attempts ?? "-"} proposal=${Boolean(rep.proposal)} revalidated=${Boolean(rep.proposal?.revalidation)}`,
    );
    console.log(`review: ${verdicts.join(" ")}`);
    const allInsufficient =
      verdicts.length > 0 && verdicts.every((v: string) => v.endsWith("=INSUFFICIENT_BASIS"));
    const ok = s.status === "COMPLETED" && rep.verdict && verdicts.length > 0 && !allInsufficient;
    console.log(ok ? "SMOKE PASS" : "SMOKE FAIL");
    process.exit(ok ? 0 : 1);
  }
  console.log(`  ${s.status} at ${secs()}`);
  if (Date.now() - started > 6 * 60 * 1000) {
    console.log("SMOKE FAIL: client timeout");
    process.exit(1);
  }
}
