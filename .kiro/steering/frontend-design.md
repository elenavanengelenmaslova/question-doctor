---
inclusion: fileMatch
fileMatchPattern: "frontend/**"
---
# QuestionDoctor — Frontend design rules (approved mockups)

The approved design lives in three standalone mockups. Open them in a browser before changing the UI;
build the real app to match them. They render the real stored response
(`docs/kiroween/prototype/live-inspection.js`) and real narrator output (`live-narration.js`).

- Containment Lab, full flow (sign-in doors, zombie scare, entry, results):
  `docs/kiroween/prototype/containment-flow.html`
- Mad Scientist, full flow (sign-in doors, scientist scare, entry, progress, results):
  `docs/kiroween/prototype/mad-scientist-flow.html` (static screens: `mad-scientist-mockup.html`)
- Professional, full flow without a scare (entry, progress, results): `docs/kiroween/prototype/pro-mockup.html`

The three are linked: start at `containment-flow.html`; each door and each top-bar switch opens that
theme's own prototype (`#enter` skips the sign-in and plays the theme's scare). In the real app this is
one page whose layout changes per theme.

Screenshots and recordings: `npx tsx scripts/record-prototype.mts`, `record-mad-flow.mts`,
`record-door.mts <theme>`, `shoot-mockups.mts`, and `check-prototypes.mts` (asserts every door and
switch lands on the right layout) from `frontend/` (output in `frontend/artifacts/prototypes/`,
git-ignored).

## Flow

- One sign-in screen ("Who will examine your question tonight?"): email + password, three small doors
  are the sign-in buttons. One click → exam screen; the chosen theme's scare plays over it (~4.7 s,
  skippable by click or Esc, none under `prefers-reduced-motion`). Professional has no scare.
- Theme switch from the top bar: the new theme's scare plays first, **every time** (also after Back /
  Forward); the theme applies while the screen is dark. Professional never has a scare. Wait for the
  clip to be playable before revealing it, so a slow first load never shows an empty frame.
  Checked by `scripts/check-theme-switching.mts [chromium|webkit]`.
- Entry in 2 steps: (1) question + "Single answer" / "Multiple answer"; (2) answers with the correct
  ones ticked, plus a collapsed "+ Extra for this question" (learning objective, reference notes).
- Exam session is set once in the right panel (phone: bottom sheet) and kept in `localStorage`:
  preset dropdown that fills in name, code and level, plus "Other…" revealing name and code fields;
  level dropdown with "Other…" + text field (a custom level is sent inside `styleGuidelines`, because
  `targetDifficulty` only accepts FOUNDATIONAL / ASSOCIATE / PROFESSIONAL / EXPERT).
- Results: verdict hero, before/after answer-key card, tabs (Overview tiles → Findings accordions with
  "read more" → corrected question side by side → Evidence), then "Copy corrected question" and a
  "next question" button.

## Themes

| | Containment Lab | Mad Scientist | Professional |
|---|---|---|---|
| Look | dark green, hazard stripes, flickering lamp, monospace | colourful lab: each review dimension is its own experiment colour (lime, cyan, magenta, orange, violet, yellow, teal), flasks, lightning | light, Mantine-style tokens (white cards, blue primary, light badges, Inter) |
| Verdict words | CONTAINED / BREACH UNRESOLVED / OBSERVED ONLY | It's alive! / The experiment failed / Merely observed | Repaired / Unresolved / Review only |
| Badge words | CLEAR / ANOMALY / BREACH / INSUFFICIENT EVIDENCE | STABLE / UNSTABLE / ABOMINATION / INCONCLUSIVE | Pass / Concerns / Fail / Insufficient basis |
| Feedback voice | narrated | narrated | original wording |
| Scare | zombie clip | scientist clip | none |

Always show the backend verdict code (REPAIRED, FAIL, …) next to the themed word. Fonts are bundled
with the app, not loaded from a third-party CDN.

## Theme voice (narrator) — hard rules

- The backend stays neutral; there is no voice field in the API and none is added. Never put voice or
  tone instructions in `stem`, `styleGuidelines` or any other request field.
- Narration runs in the Amplify `/api` server (`server/narrator.ts`) and receives only feedback texts:
  review explanations, suggestions, re-check explanations, change `what`/`why`, unresolved findings,
  citation `supports`.
- Never narrated: the question, options, option explanations, the corrected question, verdicts, ids,
  evidence basis, confidence.
- Each item is validated; on failure the original text is shown. The results show a "narrated by AI"
  bar with a "show original wording" toggle.

## Naming

Do not name other products or sites in the UI or docs; describe the Professional look as
"Mantine-style".
