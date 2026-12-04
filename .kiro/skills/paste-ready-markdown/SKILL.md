--- name: paste-ready-markdown description: Write Markdown that pastes cleanly into web editors (AWS Builder Center, Devpost, hackathon forms, CMS rich-text boxes). Every paragraph and every list item is a single line, with no hard wraps inside sentences, because those editors turn each newline into a line break. Activate when writing or editing an article, submission write-up, README or any Markdown meant to be copied into a website, and when asked to fix "extra line breaks" or "carriage returns" after pasting. ---

# Paste-ready Markdown

Markdown renderers treat a single newline inside a paragraph as a space, so hard-wrapped text looks fine in GitHub and in the IDE. Web editors such as AWS Builder Center and Devpost do not: they paste every newline as a line break, and a wrapped paragraph turns into a ragged column of short lines.

## Rules

1. **One paragraph = one line.** Never wrap prose at a column width. Let the editor soft-wrap.
2. **One list item = one line**, including its explanation. Nested items stay on their own indented lines.
3. **Blank line between blocks:** paragraphs, lists, headings, tables, images and code blocks.
4. **Tables:** one row per line (they already are). Keep cell text short; a table cannot contain a line break.
5. **Code blocks** are the only place where line breaks inside a block are meant, and they stay as written.
6. **Links and images use relative paths in the repo**; when the target site needs absolute URLs, say so to the owner rather than guessing a hosted address.
7. Before handing over a document meant for pasting, run the unwrap script on it and check that no prose line ends mid-sentence.

## Fix an existing file

```bash
node .kiro/skills/paste-ready-markdown/scripts/unwrap.mjs docs/articles/<file>.md
```

It joins continuation lines into their paragraph or list item and leaves headings, tables, images, blockquotes, blank lines and fenced code untouched. It rewrites the file in place, so review the diff afterwards.
