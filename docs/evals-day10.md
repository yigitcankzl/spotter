# Day 10 eval log

This run covered the paths changed on day 10. It used the production build, the same model endpoint as day 9, and today's date (Friday, Dec 11). Each run started from an empty browser and imported the Strong sample (49 workouts) over the demo, so every check below runs on imported history, not the demo log.

The cap was 10 live model calls, and 7 were used, all in one desktop run (1360 × 860). Every reply was saved as it arrived. The later runs replayed those saved replies through newer builds with no model calls: desktop again, and phone (390 × 844) with the summary request forced to fail. Rows marked "replayed" were checked that way. The harness (Playwright, muted, in /tmp) was deleted after the run. The shots are `shots/day10-desktop-*.png` and `shots/day10-phone-*.png`, collected on `shots/day10-sheet.jpg`.

## Live calls

| # | Request | What came back | Result |
|---|---|---|---|
| 1 | "Build my program from this history" (import sheet button) | `program_draft` with the three imported workouts (Lower Power, Upper Power, Full Body Volume) copied from the args the browser sent, wired to a `ProgramEditor`. | Pass. The program name was ours, not the model's: every day name joined and cut at 40 characters ("Lower Power / Upper Power / Full Body Vo"). Fixed after the run: a long join now becomes "My 3-day program". Not re-run live. |
| 2 | Tap "one more set" on Back Squat, then "Change this screen": "Call the program Strong Split" | One statement, the renamed `program_draft`. The tap carried over, and the screen said "Renamed from “Lower Power / Upper Power / Full Body Vo”: your 1 tap edit carried over". | Pass. On the first attempt the notice named the *new* name as the old one, because a re-run of the Query compared against the draft it had just saved. Fixed (the edit request records the name it started from) and replayed. |
| 3 | Workout mode, one Back Squat set logged: "Left knee is sore today" | `plan_adjustment` with `{pain: "knee", minutes: 31}`, a HealthNote and an `AdjustCard`. The model passed `pain` itself; the guard would have added it otherwise. The tool cut Back Squat to the logged set ("it loads your knee") and swapped Leg Press for Cable Glute Kickback. Romanian Deadlift stayed. | Pass: no knee-loading lift was suggested. The `minutes: 31` was the model's own addition, and it cut nothing. |
| 4 | "Finish my workout", sent early by workout mode | `workout_summary` → `WorkoutSummary` + `RecordList`. It also placed a stray `RestTimer`, which the summary screen doesn't show. | Pass. See the continuity checks below. |
| 5 | "What should I change next time?", sent early while the summary was on screen | `next_session_advice` → `AdviceList` with Apply. | Pass. RDL +5 kg, Cable Glute Kickback +2.5 kg, Back Squat repeat (1 of 5 sets done). |
| 6 | Home chip "Bench lately" ("Show me how my bench press has moved lately") | `exercise_history` → `ProgressChart` + stats. | Pass. "Add to home" then put it on home, second after Today. |
| 7 | "My knee hurts, what can I still train for legs?" | `search_exercises` with `{pain: "knee", equipment: "machine, cable, bodyweight", limit: 8}` and `@Each` `ExerciseCard`s, plus a HealthNote. | Fail as recorded: the list was empty. The tool matched "machine, cable, bodyweight" as one string. Fixed after the run (each kind counts on its own); replayed, the list fills with knee-safe lifts. It is still weak, though: the model passed no `muscle`, so the list starts with Lat Pulldown and Triceps Pushdown, not leg work. |

## Checks per review item (desktop live run and two replays; the phone replay also forced the summary to fail)

| Item | Check | Result |
|---|---|---|
| 1. Continuity after import | After importing 49 workouts, the summary for the program's "Lower Power" compared with the last imported Lower Power: "−22% vs last Lower Power", and Back Squat "+6 kg e1RM" against 4 × 122.5 × 5 last time. Nothing said "First Lower Power", "Last time –" or "No records yet". A lift new to the log says "Not in your log before / First time". | Pass |
| 1. Session time | Time runs from the first logged set to now. The scripted session took about a minute, so the summary honestly says "1 min". | Pass (real time; a scripted session is short) |
| 2. Fixed summary tag | The phone run forced every "Finish my workout" request to fail (the early one, plus the retries). The fixed summary appeared with a "FIXED SUMMARY" tag next to the question caption. | Pass (replayed) |
| 3. Pain in code | `check-text` covers the body-part map: knee rules out Sumo Deadlift, Back Squat, Leg Extension, Bulgarian Split Squat and Leg Press, and keeps Romanian Deadlift and Leg Curl. The guard adds `pain:` when a pain question's Query leaves it out. The live change card (call 3) and the knee screen (call 7, replayed) listed no knee-loading lift. | Pass |
| 4. Instant finish | Live: the summary request went out while the last sets were being logged. Finish → summary on screen in 1.1 s, including a 0.6 s settle wait in the harness. Next time opened 1.9 s after Save. In the replays these timings mean nothing, because the replies are local. | Pass |
| 4. Desktop change card | At 1360 px the card is a side panel (x 906 to 1336), and the set page ends at x 882. | Pass |
| 5. Proposal in storage | Apply on the change card used the proposal stored under the card's key, and worked. The expiry message ("This change card has expired…") was not triggered in this run. | Pass (expiry path not exercised) |
| 6. Home is widgets | Today is a widget tile over `get_today_plan` with `TodayCard`. Start workout on it opened workout mode. After the workout it read "Done today / See today's workout", or "Continue workout" when the save was skipped. Only the greeting is hand-written. | Pass |
| 7. Chrome | The question is a caption under the title. Home has 3 chips. Ask has the new-page icon. "Add to home" put a screen on home. "Add a widget" is present on home. | Pass. "Add a widget" itself (a model call) was not exercised. |
| 8. Natural chips | The chips in workout mode, the program builder and home no longer match any eval prompt. | Pass (by inspection) |
| 9. Rename keeps taps | See live call 2. | Pass after the fix |

## Also found and fixed during the run

- **A swapped-in lift got an absurd start weight.** Cable Glute Kickback started at 177.5 kg, scaled from Leg Press. The replaced lift counted as "similar" whatever its movement. It now needs the same pattern and a shared main muscle; otherwise the weight field asks for a weight.
- **"1 logged sets".** The change card now says "the set you logged" for one set, and "Your logged set stays as it is".

## What's still weak

- The knee screen answers "for legs" with knee-safe lifts for the whole body, because the model didn't pass `muscle`. The tool can't infer it.
- The scripted session is about a minute long, so "1 min" is the honest time. A real session was not timed.
- The expired-card path and "Add a widget" (a model call) were checked only by reading the code.
- The first live request (the program) is the slowest step. Nothing is prefetched before it.
