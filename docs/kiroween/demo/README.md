# Kiroween demo recordings

All videos are recorded by Playwright, not by hand. Files live in `frontend/artifacts/demos/`
(git-ignored); upload or copy selected ones deliberately.

## Final walkthrough (live)

`final-walkthrough.mp4`: 1920x1080, H.264, 96 s. Recorded 2026-12-03 with `npm run demo:record:live`
against the deployed Amplify preview, the demo user and the real backend. Nothing is mocked; the
inspection wait is real time (about 60 s).

| Time (approx.) | Scene | What it shows |
|---|---|---|
| 0:00 | Title card | States that the recording is live and unmocked |
| 0:05 | Sign-in | Containment Lab theme; demo user signs in (password field masked) |
| 0:12 | Specimen intake | An AWS AI Practitioner question with a wrong answer key (key on `c`) and one reference chunk |
| 0:20 | Containment procedure | HTTP 202, inspection id, status ACCEPTED → RUNNING → COMPLETED |
| 1:05 | Verdict | `REPAIRED` ("Contained"), computed by Kotlin verdict code, repair attempts 1 |
| 1:10 | Containment report | Per-dimension review of the original: factual correctness flagged the key |
| 1:20 | Countermeasure | Original preserved; proposal moves the key from `c` to `a`, change list |
| 1:27 | Re-screening | Structural check VALID, independent re-review of the proposal |
| 1:33 | Themes | Mad Scientist, Academic, back to Containment Lab: same inspection, no new request |
| 1:36 | End card | Built with Kiro, AgentCore backend, Amplify Gen 3 frontend |

The agent's output differs per run; the times and values above are from this run.

Checks before use: contact sheet (`contact-sheet.png`, a frame every 6 s) reviewed for credentials,
account ids, ARNs and API hostnames: none visible. The demo user's email is visible by design.
Google sign-in is not shown.

## Per-feature recordings (local, mock API)

Recorded with `npm run demo:record` against the local proxy and a mock API that replays stored
real inspection outputs. Each video opens with a card that says so. They show the UI behaviour, not
a live result.

| File | Feature |
|---|---|
| `01-question-submission.webm` (+ `.png`) | A: form, validation errors, loading an example |
| `02-inspection-progress.webm` (+ `-running.png`) | B: 202, inspection id, polling stages |
| `03-inspection-findings.webm` | C: verdict, per-dimension findings, evidence |
| `04-question-repair.webm` | D: original vs proposal (rewrite-aware diff), changes, revalidation |
| `05-theme-switching.webm` (+ `05-theme-*.png`) | E: three themes over one inspection |

## Why Playwright Test video, not MCP video tools

Playwright Test's built-in recording (`video: 'on'`) is reproducible from one command without an
agent in the loop, and the same specs double as assertions (a recording fails if the UI misbehaves).
The Playwright MCP video tools were not needed for this.
