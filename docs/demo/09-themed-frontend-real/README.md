# Demo: QuestionDoctor's themed frontend (spec 09)

**Video:** [`kiroween-demo.mp4`](kiroween-demo.mp4) (2:13, 1920×1080).

The judges account signs in through the Containment Lab door, then submits three real exam questions, one per theme. Each one is reviewed, repaired and revalidated by the live QuestionDoctor agent on Amazon Bedrock AgentCore.

| # | Theme | Format | Inspection id | Verdict | Real wait |
|---|---|---|---|---|---|
| 1 | Containment Lab (zombie scare at sign-in) | single answer | `o0nvP74I-ilvkttgQICmLNLquQ11CHHs` | `REPAIRED`, answer key B → A | 43.0 s |
| 2 | Mad Scientist (scientist scare on switch) | multiple answer | `6aoKa3U40Zy3B-kqdtqfdgulhM_y1Hf2` | `REPAIRED`, answer key A, B → A, C | 25.9 s |
| 3 | Professional (no scare) | single answer | `ks76_G92XQLSxNtyXerbk_UO2uMghy_R` | `REVIEW_ONLY`, no repair proposed | 9.5 s |

For questions 1 and 2 the video shows the verdict hero, the before/after answer key, the Overview tiles (flasks in Mad Scientist), a Findings "read more", the corrected question next to the unchanged original, and the narrator bar switching to the original wording and back. Question 3 ends with "Copy corrected question" offered only when there is a proposal; for a `REVIEW_ONLY` result there is none, and the Fix tab says so.

## What is real, and what was changed

- **Nothing is mocked.** The questions go to the deployed inspection API, and the narrator calls Nova Pro. The app is the local build of the same frontend code (`localhost:5174`, with the local Amplify auth and the judges account created there with the same credentials), because the preview URL is blocked by a DNS filter on the recording network.
- **Filling the form.** The recording is driven by Playwright (`frontend/e2e/demo/kiroween.spec.ts`). Each field is filled in one go, like a paste, with short pauses.
- **The only edit: the three waits are fast-forwarded.** While an inspection runs, a badge reads "waiting for the real agent run: fast-forwarded in this video"; each wait is played in about 3 s, and the badge then shows the real wait. The waits are the "Real wait" column above. Everything else plays in real time. The video was built from the raw recording with ffmpeg (`trim` and `setpts` on exactly those three segments, then `concat`).
- **Cost (estimated, not measured):** three inspections plus two narrator calls, roughly USD 0.50–2.

## All runs

1. **Attempt 1 (not published):** question 1 ran (inspection `ZsmFFR1EzHjo-j-FfpkhRFOUvONTJCHG`, `REPAIRED`, 43.0 s wait); question 2's start was refused with HTTP 429 by the proxy's start limit (then 5 per user per hour). The limit was raised to 50 per user and 1000 per server instance per hour, and the whole demo was recorded again.
2. **Attempt 2 (this video):** all three inspections completed, as listed above.
