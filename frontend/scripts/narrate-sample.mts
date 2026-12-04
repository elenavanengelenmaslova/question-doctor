/**
 * Runs the real narrator (Bedrock Nova Pro, eu-west-1) once per theme on the stored live
 * inspection, and writes the result for the design prototype. Two Bedrock calls.
 *   npx tsx scripts/narrate-sample.mts
 * Prints only counts and timings.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { bedrockComplete } from "../server/bedrockComplete.ts";
import { explanationItems, narrate, type NarratorTheme } from "../server/narrator.ts";

const live = JSON.parse(readFileSync("../docs/kiroween/prototype/live-inspection.json", "utf8"));
const items = explanationItems(live.report);
const complete = bedrockComplete("eu-west-1");
const out: Record<string, unknown> = {};
for (const theme of ["containment", "mad"] as NarratorTheme[]) {
  const t0 = Date.now();
  const r = await narrate(theme, items, complete);
  out[theme] = r.items;
  console.log(
    `${theme}: ${items.length} items, ${r.fellBack.length} fell back, ${((Date.now() - t0) / 1000).toFixed(1)} s`,
  );
}
writeFileSync(
  "../docs/kiroween/prototype/live-narration.js",
  `// Real narrator output (Bedrock Nova Pro, eu-west-1) for live-inspection.js, generated ${new Date().toISOString()}. Not edited.\nwindow.NARRATION = ${JSON.stringify(out)};\n`,
);
