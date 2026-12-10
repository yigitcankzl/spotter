# Day 2 eval log

Model: `qwen3-next-80b-instruct` (OpenAI-compatible endpoint), temperature 0.2. Each question was asked in a fresh browser with the demo log (today is Friday, Dec 11, so the plan is Lower B). The recorded programs are what the browser received. "Repair" means one of the small client-side fixes in `src/lib/program-text.ts` changed the reply before rendering:

- placing blocks that were never put on the screen
- moving inline Queries into their own statements
- the plan-day title on workout screens

**Claims** means checking the subtitle and every number or label against the tool output.

## New screens

| # | Question | Components used | Layout | Subtitle source | Claims vs data | Result |
|---|---|---|---|---|---|---|
| 1 | What should I do today? | WorkoutProgress, SetLogger (via @Each), RestTimer, Button, Columns, FollowUps | Columns: exercise list, with a side panel holding progress, timer and the Finish button | `plan.dateLabel` (tool) | Title is `plan.day`; all numbers come from tools | Pass. Close to the workout example, which is kept whole because the logging wiring must be exact. Before the full example existed, two runs typed literal titles ("What's today?" with "Upper A" when today was Lower B). |
| 2 | How's my bench going? | ProgressChart, Stat ×2, Text, FollowUps | Chart, then loose Stats (CSS packs them into one row) | `hist.subtitle` = "Bench Press · 18 sessions, Oct 12 – Dec 10" | Match. Change and trend skip deload weeks, and the hints say so. | Pass |
| 3 | How much did I train this week? | StatRow (Stat ×3), WeekStrip, MuscleVolume, FollowUps | Stats, strip, bars | `week.range` | Partial: the "Sets" Stat uses `week.volumeLabel` (kg) as its hint, which is a different metric. Same in both runs, even after a rule against it. | Partial |
| 4 | What did I do last time? | SessionDetail, FollowUps | One card: stats plus every lift | `last.subtitle` = "Thursday, Dec 10 · Yesterday" | Run 1 used `{ago: 1}` and showed Tuesday, which is wrong. After rewording the tool description, run 2 used `{ago: 0}` and showed the correct session. | Pass (run 2) |
| 5 | Plan a 30-min workout, I'm short on time *(not a chip)* | get_today_plan `{minutes: 30}`, SetLogger, WorkoutProgress, RestTimer, Button | List with progress below (no Columns) | `plan.skippedLabel` = "Skipped to fit 30 min: Seated Leg Curl, Hip Thrust, Cable Crunch" | The model typed the title "Quick Upper" while today is Lower B. Repair replaced it with `plan.day`. | Partial (needed repair) |
| 6 | Compare my squat and deadlift *(not a chip)* | exercise_history ×2, ProgressChart ×2, Stat ×2, Text ×2, Columns, FollowUps | Two charts side by side (even split) | none | Numbers match the tools. Both Stats are labelled "Best e1RM" without the lift name. Repair placed the Stats and FollowUps, which the model never put on the screen. | Partial |
| 7 | What are my PRs? | StatRow (Stat ×2), RecordList, FollowUps | Stats, then the board | `recs.subtitle` = "Best estimated 1RM for your top 10 lifts" | "Total PRs: 10" is `@Count(records)`, which is the number of lifts shown, not PRs ever set. "Recent 9 / 9 new in the last 2 weeks" matches. | Partial |
| 8 | My knee hurts, what can I do on leg day? | HealthNote, search_exercises with ExerciseCard ×2, FollowUps | Safety note, then options | Model text: "Avoid squats & lunges" | Run 1: the model wrote its own coaching Note and broken wiring. Run 2: it sent `exclude_pattern` twice, the last one won, and Back Squat was listed under "No squat or deadlift". After the fix (comma list plus a pain fragment), run 3 lists Sumo Deadlift and Leg Extension. The title "Knee-friendly legs" is still model wording. | Partial (run 3) |
| 9 | How do I squat? | FormGuide, HealthNote | One card | none | Steps and mistakes are verbatim from the curated set, with the source line shown. Run 1 rendered empty because the Query was written inline; the hoist repair fixed it. | Pass (after repair) |
| 10 | Swap front squat *(from home)* | SwapList (swap_options) | List of alternatives | `opts.subtitle` = "Alternatives for Front Squat · Quads" | Options share the primary muscles; same movement and equipment come first. Tapping "Swap in" ran `swap_exercise` and the card confirmed "Back Squat replaces Front Squat". The inline Swap menu on the workout screen was checked in localStorage, where it showed `back-squat<front-squat`. | Pass |
| 11 | Finish my workout *(from the Finish button)* | WorkoutSummary (built-in Save), RecordList (sum.prs), FollowUps | Summary card, then PRs | `sum.statusLabel` | Sets, kg, PRs and time come from `workout_summary`. Volume is compared with the same lifts last time. Saving set the session to `done`. Run 1 added two extra buttons that both saved, so the summary now has its own Save button. | Pass (run 2) |

## Edits

Each edit started from a recorded screen, with the edit typed live. The composer showed **Edit screen** for all three, and the request carried the current program. "Sent" is what the browser received, recorded by teeing `fetch` in the page. The server log line has the same counts, for example `[spotter] reply #1 (edit): model wrote 12 statements, sent 2 changed (current screen has 14): root, body`.

| Request | On screen | Model wrote | Sent to browser | Result |
|---|---|---|---|---|
| Show 8 weeks instead | Bench progress (7 statements) | 1: `hist` Query with `weeks: 8` | 1 | Pass. The subtitle updated from the tool to "16 sessions, Oct 19 – Dec 10". |
| Swap front squat | Workout (14 statements) | 3: `opts`, `swapPicker`, `root` | 3 | Pass. The SwapList landed below the FollowUps, and its action doesn't refresh the plan, so the list above updates on the next refetch. |
| Make it shorter | Workout (14 statements) | 12 (rewrote nearly everything, in 4 tries) | 2: `root`, `body` | The patch is real after server-side filtering. The intent is wrong: the model removed the FollowUps and the Finish button instead of using `{minutes: 30}`. |

## Intent heuristic

`intentOf()` in `src/lib/program-text.ts` decides new versus edit. `node scripts/check-text.ts` runs 13 phrasings through it:

- "make it shorter", "swap squats", "show 8 weeks instead" and "add deadlift" edit the open screen.
- "what did I do last time?", "compare my squat and deadlift", "my knee hurts" and "how do I squat?" open a new screen.

## Rough spots

- The model often names Stats loosely (#3, #6, #7), and in a few cases writes its own wording in titles and subtitles (#8).
- "Make it shorter" on the workout screen doesn't shorten the workout.
- Without the whole workout example, the model rewrote the workout screen badly. That one screen stays a full example; the rest are fragments.
