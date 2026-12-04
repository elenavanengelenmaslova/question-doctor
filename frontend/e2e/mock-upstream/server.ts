import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * A controlled stand-in for the QuestionDoctor inspection API, for the browser integration suite
 * and the local per-feature demo recordings ONLY. It speaks the real contract (docs/api/openapi.yaml):
 * 202 on POST, 200 on GET with ACCEPTED → RUNNING → COMPLETED|FAILED, 400/404 as {"error"}.
 * Its COMPLETED bodies are real stored inspection outputs (tests/fixtures/*.json); nothing here is
 * ever shown as a live result.
 *
 * The scenario is picked by a marker in the stem: [mock:failed], [mock:reject], [mock:unresolved],
 * [mock:review-only]; anything else completes as the stored REPAIRED inspection.
 */
const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string) =>
  JSON.parse(readFileSync(join(here, "../../tests/fixtures", `${name}.json`), "utf8"));
const port = Number(process.env.MOCK_PORT ?? 8790);
const runningPolls = Number(process.env.MOCK_RUNNING_POLLS ?? 2);

type Run = { scenario: string; polls: number };
const runs = new Map<string, Run>();
let counter = 0;

function send(res: import("node:http").ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://mock");
  if (url.pathname === "/health") return send(res, 200, { status: "ok" });
  if (req.method === "POST" && url.pathname === "/v1/inspections") {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      let body: { stem?: string };
      try {
        body = JSON.parse(raw);
      } catch {
        return send(res, 400, { error: "The request body is not valid JSON." });
      }
      const stem = body.stem ?? "";
      if (stem.includes("[mock:reject]"))
        return send(res, 400, { error: "SINGLE_ANSWER questions require exactly one correct option." });
      const scenario = /\[mock:(failed|unresolved|review-only)\]/.exec(stem)?.[1] ?? "repaired";
      const id = `mock${String(++counter).padStart(4, "0")}-abcdefghijklmnopqrstu`.slice(0, 32);
      runs.set(id, { scenario, polls: 0 });
      return send(res, 202, { inspectionId: id, status: "ACCEPTED" });
    });
    return;
  }
  const m = /^\/v1\/inspections\/([A-Za-z0-9_-]+)$/.exec(url.pathname);
  if (req.method === "GET" && m) {
    const run = runs.get(m[1]!);
    if (!run) return send(res, 404, { error: "Inspection not found." });
    run.polls += 1;
    if (run.polls <= runningPolls)
      return send(res, 200, { inspectionId: m[1], status: run.polls === 1 ? "ACCEPTED" : "RUNNING" });
    if (run.scenario === "failed")
      return send(res, 200, {
        inspectionId: m[1],
        status: "FAILED",
        failureReason: "TIMEOUT",
        stopReason: "TIMEOUT",
      });
    const stored = fixture(run.scenario);
    delete stored._provenance;
    return send(res, 200, { ...stored, inspectionId: m[1] });
  }
  return send(res, 404, { error: "Not found." });
}).listen(port, "127.0.0.1", () => console.log(JSON.stringify({ msg: "mock upstream listening", port })));
