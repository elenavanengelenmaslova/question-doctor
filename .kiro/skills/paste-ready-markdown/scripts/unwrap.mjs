#!/usr/bin/env node
// Joins hard-wrapped Markdown so each paragraph and each list item is one line.
// Leaves headings, tables, images, blockquotes, blank lines and fenced code blocks as they are.
// Usage: node .kiro/skills/paste-ready-markdown/scripts/unwrap.mjs <file.md>... (rewrites in place)
import { readFileSync, writeFileSync } from "node:fs";

const isItem = (l) => /^\s*([-*+]|\d+\.)\s/.test(l);
const isBlock = (l) => /^\s*(#|\||!\[|>|```)/.test(l) || l.trim() === "";

for (const file of process.argv.slice(2)) {
  const lines = readFileSync(file, "utf8").split("\n");
  const out = [];
  let fence = false;
  for (const l of lines) {
    if (/^\s*```/.test(l)) { fence = !fence; out.push(l); continue; }
    if (fence) { out.push(l); continue; }
    const prev = out[out.length - 1];
    if (prev !== undefined && !isBlock(prev) && !isBlock(l) && !isItem(l)) {
      out[out.length - 1] = prev.replace(/\s+$/, "") + " " + l.trim();
    } else out.push(l);
  }
  writeFileSync(file, out.join("\n"));
  console.log(`${file}: ${lines.length} -> ${out.length} lines`);
}
