# Spotter

A strength-training log where every question opens the right screen, not a chat reply.

Ask "What should I do today?" and you get a workout screen with a set table and a rest timer. Ask "How's my bench going?" and you get an e1RM chart with PR markers. Ask "How much did I train this week?" and you get a week strip and sets per muscle group. The model ([OpenUI Lang](https://www.openui.com)) only decides which screen to build and which lifts to show. Every weight, rep, PR and volume number comes from your log through OpenUI `Query` and `Mutation` tools that run in the browser.

Built for the Burn The Chat buildathon (Application track).

![Day 3 screens: phone (top two rows) and desktop](shots/day3-sheet.jpg)

## The look: a training notebook

Lifters have always logged sets in paper notebooks, so Spotter looks like one that answers back: dotted paper, navy ink, hand-drawn outlines, a red pen for records and warnings.

- **Numbers stay clean.** Headings, labels and notes are handwritten (Kalam), but every number is set in Atkinson Hyperlegible Next with tabular figures. Kalam is loaded without its digits, so even a number inside a handwritten label ("Bench Press best e1RM", "+2.5 kg: you hit every rep") falls back to the legible face.
- **Logging like paper.** kg and reps sit on fill-in lines in a ruled table; a done set gets a pen tick and a highlighter stroke.
- **The rest timer is a sticky note.** On phones it is a slim strip above the input (the list gets extra room underneath, so it never hides the last set); on desktop it sits in the side panel.
- **Home is a notebook spread.** On desktop, today's workout, this week and the last workout sit on the left page; the questions and recent records on the right. On a phone they stack, with the questions right after this week. Home reads the log directly, with no model call.
- **Records get circled.** A PR value and the latest PR on a chart get a red pen loop.
- **Every lift is drawn.** Each exercise has an ink stick-figure sketch of how it moves, the kind a coach scribbles in a margin: it loops between the start and end pose, with a red-pen arrow for the working direction (a straight edge for a plank hold). It sits by each lift in the workout (tap it to enlarge), on swap alternatives, large next to the form steps, and small on PR rows. With reduced motion it is a still strip of both poses. 17 patterns with their variants, plus a generic fallback no catalog lift needs (squat, front and goblet squat, hinge and back extension, lunge, hip thrust, flat and incline bench, overhead press, row and seated row, pull-up and pulldown, curl and hammer curl, triceps pushdown, overhead extension, skull crusher, kickback and dips, lateral and front raise, shrug and upright row, farmer's carry, calf raise, leg press, leg extension and curl, plank, hanging raise and crunch) are built from fixed bone lengths with two-bone IK, so limbs never stretch between poses and the bar stays over mid-foot on squats and deadlifts (`src/lib/movements.ts`). Standing arm and shoulder lifts face the viewer, so the moving arm and the weight read even at 40 px. Every catalog lift is hand-mapped to one in `data/exercises.json` (`sketch`), and the equipment drawn (plate, dumbbell, cable) comes from the catalog. All of them on one sheet at 200 px and 40 px: [shots/day6-movements.jpg](shots/day6-movements.jpg).
- **Workout mode.** Start workout (on home, or the button under the progress ring on the workout screen) opens a full-screen page for the gym: one lift at a time with its sketch large and animating, the target and the suggested weight from the overload rule, last time's numbers, and big set rows with ± steppers (a new weight carries on to the sets after it) and a large tick. A tick logs the set through the same `log_set` tool and turns the page into a rest countdown with −15, +15, Skip and what comes next (the next set, or the next lift with its sketch); when it ends the phone buzzes and the page flashes, no sound. Swipe or Prev/Next between lifts, jump from the list of lifts (beside the page on desktop), or swap a lift without leaving. The session clock, the current lift, the rest and the dialled-in weights survive a reload; minimise it to a bar and resume from anywhere. Finish opens the summary screen (a fixed program, no model call) to save. The screen stays awake through the Wake Lock API where the browser has it. No model call is needed; the model reaches it through `WorkoutProgress`, which carries the button. Run end to end on the production build: [shots/day6-sheet.jpg](shots/day6-sheet.jpg).
- **Charts are pencil on graph paper.** The graph-paper cells line up with the labelled values.
- **Plates are drawn too.** In workout mode, tap the weight on a barbell lift and the sketch turns into the bar's sleeve with each plate inked in and its weight under it, plus the sentence a training partner would say: "20 kg bar + 25 + 10 + 2.5 each side". It follows the set that is up next, and your own bar and plates.

## Bring your history, kg or lb, offline

- **Import from Strong or Hevy.** "Import from Strong or Hevy" on the welcome card or in the data menu opens a sheet: drop or pick the CSV the app exports. It is parsed in the browser (nothing is uploaded, no model). The preview shows the workouts, sets, date range, the unit, what was left out (warm-ups, timed and cardio sets, rest-timer and note rows), and every lift with how it matched the catalog: exact name, an alias table of Strong and Hevy names ("Bench Press (Barbell)", "Triceps Pushdown (Cable - Straight Bar)", "Seated Cable Row - V Grip (Cable)"), or a fuzzy word match marked "Close match, check it". Each lift has a picker to fix the match. Lifts that match nothing are kept as your own lifts with the plain sketch; their history, records and charts work like any other. Confirming replaces the demo data (or, once you have your own log, adds to it or replaces it). Two sample files (`public/samples/`) let anyone try it without an export.
- **The formats, checked against real files.** Neither app publishes a column spec, so the parser was checked against export files people committed to public repos and against open-source importers (sources are cited at the top of `src/lib/import/formats.ts`). Columns are found by header name. It reads Strong's iOS layout (comma, `Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE`, no unit column), its Android layout (`;`, every field quoted, `"Weight (kg)"` or `"Weight (lbs)"`), the older Android layout with `Weight Unit` per row, and Hevy's `workout_data.csv` (`weight_kg` or `weight_lbs`, dates like `5 Dec 2025, 11:37`). Strong's `W`/`D`/`F` set orders, `Rest Timer` and `Note` rows, Hevy's `warmup`/`dropset`/`failure` set types, quoted notes with commas and line breaks, CRLF and a BOM are handled.
- **Unit detection.** Hevy and Strong's Android exports name their unit. Strong's iOS export doesn't, so Spotter guesses from the loads (82.5 and 61.25 read as kg; 135, 185 and 225, or a 300 lb deadlift, read as lb), says why, shows the heaviest squat in that unit so a wrong guess stands out, and lets you switch it.
- **kg or lb.** Units, plates & export (data menu) switches the whole app. The log is always stored in kg; the tools return every number and label already in your unit (`src/lib/units.ts` wraps the tool provider), so the model never converts. Steppers move 2.5 kg or 5 lb (bigger program steps become 10 lb), suggested loads snap to whole 5 lb, and `log_set` weights are turned back into kg exactly, so 225 lb stays 225 lb.
- **Plate calculator.** The same sheet sets your bar (20, 15 or 10 kg; 45, 35 or 25 lb) and which plates you have (25 to 1.25 kg, 45 to 2.5 lb). If your plates can't make a weight exactly, it says how close it gets. The model can draw it too, as the `PlateMath` block.
- **Export.** Download CSV writes Strong's Android column layout with the weight unit in the header, so Spotter (or another Strong importer) reads it back; JSON backup writes the whole log and settings, and the import sheet restores it.
- **Installable and offline.** A web app manifest (standalone, paper colours, notebook-style icons drawn by `scripts/make-icons.mjs`) and a hand-written service worker (`public/sw.js`): the page is network-first with a cached copy, Next's hashed build files, fonts and icons are cache-first, and the files of the first visit are cached as soon as the worker is ready. With the log in localStorage, home, workout mode, logging sets and pinned screens work with no network; a question asked offline gets a note saying so. An "Offline" tag shows in the top bar or the side rail.

Checked end to end on the production build, phone 390 px and desktop 1440 px: import each sample and see the history, records and charts; switch to lb and back; the plates in workout mode; reload offline and log a set; export, then import the export. [shots/import-sheet.jpg](shots/import-sheet.jpg)

Latest polish (home spread, timer strip, tool titles): [shots/day4-sheet.jpg](shots/day4-sheet.jpg). Movement sketches in the app: [shots/day5-sheet.jpg](shots/day5-sheet.jpg). Workout mode: [shots/day6-sheet.jpg](shots/day6-sheet.jpg).

Fonts are self-hosted (Kalam, SIL OFL, in `src/app/fonts/`; Atkinson Hyperlegible Next, SIL OFL, bundled at build time by `next/font`). Text contrast is WCAG AA or better; the outlines are wobbled by one SVG filter, never the text. Before and after: [shots/day3-before-after.jpg](shots/day3-before-after.jpg).

## How it works

- **Screens, not messages.** The model writes one OpenUI Lang program per question. It streams into the main view as a full screen with `root = Screen(...)`. While it streams, the app renders every finished statement right away, so each `Query` runs as soon as its line is complete and the screen fills in with real data before the reply ends.
- **The model picks the layout.** The prompt gives small patterns (bind a Query, log through a `$binding`, a Mutation behind a button, two columns) and rules for choosing a layout, not whole screens. The workout screen is the exception: it is one full example because the logging wiring must be exact. On desktop, `Columns` puts the big block (set list, chart) next to a side panel (progress, rest timer, stats); on a phone the side panel comes after the big block, so Finish sits below the exercises.
- **Small repairs.** Before rendering, the client places blocks the model wrote but never put on the screen, moves inline Queries into their own statements, on workout screens replaces a typed title with the program day from the plan, wraps a single block passed to `Section` in a list (otherwise the whole section is dropped), and makes every action that runs the swap Mutation also rerun today's plan, so a swap added by an edit refreshes the list above it (`src/lib/program-text.ts`, checked by `node scripts/check-text.ts`).
- **Ready-made stats and titles.** Tools return stats with their own label, value and short hint (`hist.stats.best` is "Back Squat best e1RM", `week.stats.sets` has a sets comparison as its hint), and a `screenTitle` ("Bench Press progress", "Quads without squats or lunges", "Finish Lower B", "Lower B saved"). The model writes `Stat(hist.stats.best)` and `Screen(hist.screenTitle, ...)`; when one tool answers the screen and the model typed its own title anyway, the client swaps in the tool's. Only screens that combine tools (a comparison) keep the model's title.
- **Live data, no invented numbers.** Programs read data with `Query("get_today_plan" | "exercise_history" | "weekly_volume" | ...)` and write with `Mutation("log_set", {set: $set})`. Tools are a client-side `toolProvider` over the local log (`src/lib/tools.ts`).
- **Logging sets.** `SetLogger` writes the checked set into the `$set` binding and runs `Action([@Run(logSet), @Run(plan)])`, so the set is saved through the `log_set` mutation and the plan query refetches. The `log_set` tool emits an event that starts the `RestTimer`.
- **Pinned screens.** Pin saves the program text. Opening a pin renders it again with no model call; its queries read your current data.
- **Edit or new screen.** With a screen open, a wording heuristic decides: "make it shorter", "swap squats", "show 8 weeks instead" edit the screen; questions ("what did I do last time?") open a new one. The input bar shows which it will do. For an edit the server forwards only the statements that differ from the current screen (the model often repeats unchanged lines), and the browser merges them with `mergeStatements`. The server logs how many statements the model wrote and how many it sent.
- **Swap.** Each exercise in the workout has a Swap menu with catalog alternatives for the same primary muscles, same movement and equipment first; picking one runs the `swap_exercise` mutation (only before any set of it is logged). Typing "swap front squat" gets a screen with the same alternatives (`swap_options` + `SwapList`).
- **Finish.** "Finish workout" opens a summary: sets, kg lifted compared with the same lifts last time, PRs hit today, and each lift against last time. Its Save button runs `finish_workout`, which ends the session.
- **History, PRs, form.** "What did I do last time?" shows the last session lift by lift (`session_detail`). "What are my PRs?" shows the best e1RM per lift (`personal_records`). "How do I squat?" shows setup, steps and common mistakes from a short curated text set for 11 main lifts (`src/lib/form-guides.ts`), with its source line; the model doesn't write coaching text. Other lifts fall back to the wger description.
- **Deloads.** On progress charts the line follows working sessions only; deload sessions are hollow markers on a strip under the plot, and change and trend skip them.
- **Health line.** Any mention of pain or injury should add a fixed `HealthNote` ("If pain persists, see a professional"); the prompt requires it and it appeared in every pain test. Spotter doesn't diagnose.
- **Demo data and starting fresh.** The first visit explains that the log is demo data, with a "Start fresh" button that empties the log. One "Demo data" control (sidebar on desktop, top bar on phones) can reset the demo or start fresh at any time.

Custom components (`src/lib/library.tsx`): `Screen`, `Columns`, `Section`, `StatRow`/`Stat`, `Text`, `Note`, `HealthNote`, `FollowUps`, `Button`, `WorkoutProgress`, `SetLogger`, `RestTimer`, `SwapList`, `WorkoutSummary`, `ProgressChart`, `MuscleVolume`, `WeekStrip`, `SessionList`, `SessionDetail`, `RecordList`, `ExerciseCard`, `FormGuide`, `MovementSketch` (the workout, swap, form, PR and exercise blocks already draw it; the model can place it elsewhere), `PlateMath` (plates per side for a weight from a tool). The system prompt is generated from this library (`npm run spec` writes `src/generated/spec.json`) plus tool specs, rules and patterns (`src/lib/prompt.ts`, `src/lib/examples.ts`).

Tools: `get_today_plan` (optional `minutes` budget), `exercise_history`, `weekly_volume`, `personal_records`, `list_recent_sessions`, `session_detail`, `workout_summary`, `swap_options`, `search_exercises`, `exercise_info`, `form_guide`, and the mutations `log_set`, `swap_exercise`, `finish_workout`.

A test run of 11 questions and 3 edits, with what the model got right and wrong, is in [docs/evals-day2.md](docs/evals-day2.md).

## What's real and what's demo

| | |
|---|---|
| Training log | **Demo data.** About 8 weeks of generated history for one demo lifter ("Alex") on a 4-day upper/lower split: progressive overload with noise, a bench stall, a missed week of squats, a deload two weeks ago and a bench PR this week. Dates are relative to today. It is labelled "Demo data" in the app and can be reset. |
| Sets you log | Real. Stored in your browser's localStorage, together with the demo history (or alone after "Start fresh" or an import). Nothing is sent to a server. |
| Imported history | Real: your Strong or Hevy export, parsed in the browser. The two sample exports in `tests/fixtures/` (also offered in the app) are handmade: generated workouts for a made-up lifter, with no real names. |
| Form notes | Written for this app: general technique cues for 11 lifts, labelled as such on screen. Not personal coaching. |
| Exercise catalog | Real. 128 common lifts from the [wger](https://wger.de) exercise database (CC-BY-SA 4.0), snapshot in `data/exercises.json`, built by `npm run catalog`. Display names, muscle groups and equipment were corrected by hand for some entries. |
| Screens | Written live by the model for each question. |

## Run it

Requires Node 22+ and an OpenAI-compatible chat completions endpoint.

```bash
npm install
cat > .env <<'EOF'
OPENUI_LLM_API_BASE=https://your-endpoint/v1
OPENUI_LLM_API_KEY=...
OPENUI_LLM_MODEL=your-model
EOF
npm run dev      # http://127.0.0.1:3000
# or
npm run build && npm start
```

Checks (plain Node, no test runner): `node scripts/check-text.ts` for the program-text helpers and sketches, `node scripts/check-import.ts` for CSV parsing, unit conversion, name matching, plate math and export round trips against the fixtures in `tests/fixtures/`.

The key stays on the server: the browser calls `/api/screen`, which streams the model's reply. Development was done with `qwen3-next-80b-instruct`.

## Known limits

- Titles and stat labels come from the tools; the model still writes its own subtitles and section names on some screens (for example "Safe alternatives for knee pain"). The day 2 eval log shows the mislabels the tool labels fixed.
- "Make it shorter" on the workout screen produces a real patch but drops blocks instead of shortening the workout; asking "plan a 30-min workout" does shorten it.
- The edit/new decision is a keyword heuristic.
- Movement sketches are one figure per pattern or variant, so close lifts share a drawing (barbell and EZ-bar curl, pushdown and rope pushdown, calf raise standing and seated), and the wobbly ink filter has only been checked in Chromium.
- Workout mode keeps its own state (clock, current lift, rest) in this browser's storage, like the log. Vibration and Wake Lock depend on the browser (no vibration on iPhone Safari).
- One program. Imported workouts keep their own names ("Push", "Lower Power") in history, but today's plan still comes from the program.
- Import keeps sets with weight × reps; timed and cardio sets are counted and left out. Strong's iOS export doesn't name its unit, so that one is a guess you can correct. Imported sessions aren't marked as deloads, so a light week shows as a dip on the chart.
- Unit switches convert at display: demo data logged in kg shows as 176.5 lb, not a round number.
- Offline needs one online visit after the service worker installs; the service worker is only registered in production builds.

## Credits

Exercise data: [wger](https://wger.de), CC-BY-SA 4.0. Strong and Hevy are trademarks of their owners; Spotter only reads the CSV files they export. UI runtime: [OpenUI](https://github.com/thesysdev/openui). Fonts: [Kalam](https://fonts.google.com/specimen/Kalam) (Indian Type Foundry) and [Atkinson Hyperlegible Next](https://fonts.google.com/specimen/Atkinson+Hyperlegible+Next) (Braille Institute), both SIL Open Font License.
