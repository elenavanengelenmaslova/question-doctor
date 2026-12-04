/**
 * Writes the theme dictionary (src/themes/lexicon.ts) as a plain script for the standalone design
 * prototypes, which open from file:// and cannot import modules. The output is run through Prettier
 * with this project's config, so the generated file is already formatted.
 *   npx tsx scripts/build-lexicon.mts
 */
import { writeFileSync } from "node:fs";
import { format, resolveConfig } from "prettier";
import { LEXICON } from "../src/themes/lexicon.ts";

const OUT = "../docs/kiroween/prototype/theme-lexicon.js";

const source =
  `// Generated from frontend/src/themes/lexicon.ts by frontend/scripts/build-lexicon.mts. Do not edit.\n` +
  `window.LEXICON = ${JSON.stringify(LEXICON, null, 1)};\n` +
  // fill every [data-lex="key"] (text) and [data-lex-ph="key"] (placeholder) from one theme
  `window.applyLexicon = function (theme, root) {\n` +
  `  var L = window.LEXICON[theme]; root = root || document;\n` +
  `  root.querySelectorAll("[data-lex]").forEach(function (el) { var v = L[el.dataset.lex]; if (v != null) el.textContent = v; });\n` +
  `  root.querySelectorAll("[data-lex-ph]").forEach(function (el) { var v = L[el.dataset.lexPh]; if (v != null) el.placeholder = v; });\n` +
  `  return L;\n` +
  `};\n`;

// Resolve the config for the output's own location (outside frontend/, so today Prettier's defaults),
// so `prettier --check` on the generated file agrees wherever it is run from.
const config = (await resolveConfig(OUT)) ?? {};
writeFileSync(OUT, await format(source, { ...config, parser: "babel" }));
console.log("wrote docs/kiroween/prototype/theme-lexicon.js");
