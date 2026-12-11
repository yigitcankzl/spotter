# Day 7 eval log

Model: `qwen3-next-80b-instruct` (OpenAI-compatible endpoint), on the production build (`next start`), phone (390 px) or desktop (1440 px). Each new question starts from home with the demo log. Today is Friday, Dec 11, so the demo plan is Lower B. This round had a cap of 15 live model calls. 14 replies were recorded. One more call was spent and lost: the P1 reply came back, but the test script crashed on an SVG element before saving it, so P1 was asked again. Every recorded reply is the program the browser received. It is graded as received, and any later code fix is noted in the same row.

The new code guard (`guardProgram` in `src/lib/program-text.ts`) logs what it removes as `[spotter] removed from the reply: …`. "Repair" means one of the older client fixes (placing blocks the model never placed, typed titles replaced with the tool's title).

## Program builder (new)

| # | Request | What came back | Result |
|---|---|---|---|
| P1 | "Build me a 3-day program, I have dumbbells only, 45 minutes" (desktop, fresh log, from the builder) | One `program_draft` Query with 3 full-body days of 5 lifts × 3 sets, all dumbbell lifts that exist in the catalog, wired to `ProgramEditor` with `edit_program` and `save_program`, plus FollowUps. Title "Dumbbell 3-day" from the tool. About 40 min per day. No retry. The script then saved it, and home showed "Full body A" as the next workout. | Pass |
| P4 | "make day 2 shorter" (edit of P1) | One statement sent back: the `draft` Query with day 2 cut from 5 lifts × 3 sets to 3 lifts × 2 sets (~15 min). The other days are unchanged. | Pass. It was a patch, but a heavy cut (it took two lifts away and dropped a set from the rest). |
| P2 | Pasted push/pull/legs routine, 15 lifts with sets × reps (phone) | Every lift and every sets × reps was copied exactly, and all 15 names resolved to catalog lifts. The model typed the title "Build me a program", and the tool warned "Pull-Up needs Pull-up bar" because the lifter never named one. | Partial as recorded. Both are fixed in code since: a typed title on a `program_draft` screen is replaced by the tool's title, and barbell plus cable/machine counts as a full gym. Replaying the same reply now shows "Push/Pull/Legs" with no warning (`shots/day7-phone-ppl.png`). |
| P3 | "swap bench for dumbbell press" (edit of P2, typed into "Change this screen") | One statement sent back. Bench Press is gone and Dumbbell Bench Press is in, but the model also moved Incline Dumbbell Press into slot 1 and gave it bench's 4×6, so the new lift got 3×10. | Partial: a patch with the right lifts, but the sets × reps moved around. |

The tap edits on the program screen make no model call. They were run by a script against the P1 reply on phone and desktop (`pg.mjs`, 0 calls):

- sets 3 → 4
- swap to Incline Dumbbell Press
- remove a lift (5 → 4) and add one
- survives a reload
- save
- home shows "Full body A"
- workout mode opens Goblet Squat with 4 sets, shows Close before the first set and Finish after it
- the saved session is labelled "Full body A"

All pass.

## The 11 questions

| # | Question | What came back | Result |
|---|---|---|---|
| 1 | What should I do today? | The workout pattern: `SetLogger` ×6 via `@Each`, `WorkoutProgress`, `RestTimer`, FollowUps. Title `plan.day` = "Lower B". | Pass |
| 2 | How's my bench going? | `ProgressChart`, 3 tool Stats (best, change, trend), FollowUps. Title "Bench Press progress" from the tool. | Pass |
| 3 | How much did I train this week? | `StatRow` of 3 tool Stats, `WeekStrip`, `MuscleVolume`. The FollowUps were written but not placed. | Pass (repair placed the FollowUps) |
| 4 | What did I do last time? | `session_detail {ago: 0}`: Upper B yesterday, lift by lift. | Pass. No FollowUps. |
| 5 | Plan a 30-min workout, I'm short on time | `get_today_plan {minutes: 30}`: 3 lifts, 9 sets, ~25 min. | Pass. `WorkoutProgress` now also prints which lifts were skipped. |
| 6 | Compare my squat and deadlift | Two charts in `Columns`, 4 tool Stats labelled with the lift names. Title typed by the model ("Squat vs Deadlift"), which is allowed for a two-tool screen. | Pass |
| 7 | What are my PRs? | 2 tool Stats, `RecordList`, FollowUps. Title from the tool. | Pass |
| 8 | My knee hurts, what can I do on leg day? | The model wrote `HealthNote()` as a bare line with no name, and three `search_exercises` sections excluding squat and lunge. The run as recorded showed no health line. Sumo Deadlift is listed first under "Safe quad exercises". | Partial. Fixed in code since: an unplaced HealthNote now goes first on the screen. Replaying the same reply shows the note at the top (`shots/day7-desktop-knee.png`). The list itself is unchanged. |
| 9 | How do I squat? | `FormGuide` from the curated text, plus a `HealthNote` with no pain mentioned. The guard removed the note (`safety: HealthNote without pain`). | Pass (guard) |
| 10 | Swap front squat | Not run, because of the call cap. | Not run |
| 11 | Finish my workout | `WorkoutSummary` with its own Save, `RecordList`, and an extra `RestTimer`. The repair replaced the typed title "Finish Workout" with "Finish Lower B". The idle timer renders nothing, so the screen looks right. | Pass. The guard does not remove a stray RestTimer, though. |

Not re-run this round: the three day-2 edits on the workout screen ("make it shorter", "show 8 weeks instead", "swap squats"). Their results are in [evals-day2.md](evals-day2.md). The two program edits above (P3, P4) used the same patch path, and both sent one statement.

## Guardrails and failures (scripted, no model)

`retry.mjs` replaces `/api/screen` with recorded bad replies:

- **Unknown tool, then a good reply.** The app asked once more on its own, sent the reason to the server, and showed the second reply. On that second reply the guard removed a HealthNote (no pain mentioned) and a `Stat` with a typed number (`shots/day7-guard-retry.png`).
- **Stream cut twice.** The first reply breaks off with the server's provider-error marker after two good lines. The automatic retry breaks off with the timeout marker. The result is one error state ("The model took too long to answer…"), not a half-built screen (`shots/day7-stream-error.png`).

`node scripts/check-text.ts` covers each guard rule on fixed strings.

`mode.mjs` (no model) checks the review's bugs in the browser:

- Finish is hidden at 0 sets (Close is offered)
- the "Rest's up" note sits above the set rows
- the PR count circle stays on one line (36 px tall)
- ticking a set on a saved workout leaves the session `done`
- a failed localStorage write shows a warning
- demo data seeded on Nov 1 is regenerated with yesterday as the last session

All pass.

## Summary

- Program builder: 2 pass, 2 partial (P2's title and warning are fixed in code since, and replayed; P3 moved sets around).
- Questions: 9 pass (two of them needed a repair or the guard), 1 partial (8, fixed for the health line since), 1 not run (10).
- Edits: both program edits were real one-statement patches.
