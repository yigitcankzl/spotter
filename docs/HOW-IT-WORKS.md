# How Spotter works

The details behind the [README](../README.md): the daily loop, what the model writes and what the code decides, the look, import and units, and the known limits.

## The daily loop

1. **Describe your training.** A fresh log opens on the program builder (the Today widget on home, before there is a program). Type how you train ("3 days a week, dumbbells and a bench, 45 minutes") or paste your own routine ("Push: bench press 4x6, overhead press 3x8, …").
2. **The model writes the program, the tools check it.** The model writes the days, the lifts and the sets × reps into one `program_draft` Query and wires a `ProgramEditor`:
   - The tool matches every lift to the exercise catalog and leaves out names it can't find, with a warning.
   - It fits the days to what you said, in code: a lift that needs equipment you don't have ("dumbbells only", "no barbell") is swapped for a catalog lift that fits, and with a time budget each day is cut to it by the minutes estimate (accessories first, then sets above 3, then lifts from the end). The screen sums it up in one line ("Fitted to 45 min: 9 lifts left out, 3 swapped for your equipment", counted from the same changes) with the per-day list under "details". If the model leaves your minutes or equipment out of `program_draft`, the guard adds them from your words, and "Fit each day in 45 minutes" on a program screen re-fits the draft even if the model's patch left it alone.
   - It fills in rest times and weight steps, and estimates the minutes per day.
3. **Change it by tapping or by asking.**
   - Taps go through the `edit_program` Mutation with no model call: sets and reps steppers, Swap (alternatives that fit your equipment), remove, and "+ Add a lift". Taps survive a reload.
   - "Change this screen" takes a sentence ("make day 2 shorter", "swap bench for dumbbell press"). The model sends back only the statement that changed, and your taps are applied again on top of it. If that change renames the program, the taps carry over and the screen says so ("Renamed from …: your 2 tap edits carried over"). A new program request starts clean.
4. **Use this program.** `save_program` makes it the active program in this browser. Today's plan, the overload rule, home and workout mode all follow it. The demo log keeps its own upper/lower program, and "Or use the sample upper / lower program" adopts it on a fresh log.
5. **Train.** Start workout opens workout mode: one lift at a time, big set rows, a rest countdown after each tick, and Finish once a set is logged.
6. **Change the workout mid-session.** Ask in workout mode takes what changed, in your words: a sore knee, ten minutes left, a rack someone else is using.
   - The model gets today's lifts and set counts, and proposes a change in one `plan_adjustment` Query: lifts to drop or swap, fewer sets, equipment to avoid, or the minutes left.
   - The tool checks it against the session and leaves logged sets out of it.
   - **Pain is decided in code, not by the model.** A body-part map (`src/lib/pain.ts`) lists the patterns and lifts each sore part rules out: knee (squats and split squats, lunges, leg press, leg extension, sumo deadlift, step-ups), shoulder (overhead pressing, raises, flyes, dips, upright rows, pull-ups), lower back (hinges, bent-over rows, good mornings, back and front squats), plus elbow, wrist and hip. `plan_adjustment`, `swap_options` and `search_exercises` take a `pain` argument; if the question names a sore part and the model leaves the argument out, the guard adds it. The tool then swaps or drops every lift not yet started that loads that part, replaces a swap target the model picked if it loads it too, and keeps alternatives to safe ones. Knee pain never lists Sumo Deadlift.
   - The proposal is stored in the browser (`spotter.adjust.v1`), keyed by the card, so a card that was reloaded or pinned can still Apply. If the session has moved on since, Apply says the card has expired and asks for a fresh one.
   - An `AdjustCard` shows what changes, what stays, and what is left, with Apply and Undo (`apply_adjustment`, `undo_adjustment`).
   - A question that mentions pain gets the HealthNote. If the model leaves it out, the guard adds it.
7. **Finish.** The summary request starts in the background once the workout is three-quarters logged (or the last lift is up), so Finish usually opens it at once. The reply is a program of Queries, so sets logged after it was written still show. The summary compares with the last time you did the same workout, matched by the workout's name or its lifts, so a workout imported from Strong or Hevy counts as "last time" for the new program's day. Time is measured from the first logged set to now. If the reply fails or has no `WorkoutSummary`, a fixed program is shown instead, with a small "fixed summary" tag in the header. Save runs `finish_workout`; after that, `log_set` refuses to reopen the saved session.
8. **Next time.** The next-time screen is requested while you read the summary. Saving opens a model-written "Next" screen over `next_session_advice`. That tool's rule calls each lift add weight (every set hit its reps), deload 10% (reps missed twice at the same weight) or repeat. "Apply to my program" (`apply_advice`) makes those the starting weights of the next session.
9. **Home is yours.** Under a plain greeting, everything on home is a widget: a stored OpenUI program (`root = Widget(...)`) that re-runs its Queries whenever home opens, with no model call.
   - The first is Today: `Widget` over `Query("get_today_plan")` with a `TodayCard`, whose Start / Continue workout button opens workout mode (and which shows the program builder before there is a program). It has a pencil like the others, and it always stays first.
   - "Add to home" on any screen puts that screen on home (its root swapped to `Widget`). "Add a widget" on home takes a sentence and asks the model for a widget. A question that says "on my home page" does the same; no other wording sends a reply to home.
   - A widget can be moved, removed, opened as a full screen, or changed in place ("show 16 weeks instead", sent as a patch).
   - A pinned screen goes on home with one tap.
   - The demo starts with Today and three default widgets, written by hand and marked as defaults in `src/lib/home-widgets.ts`.
10. **Ask about it.** Ask (the new-page icon) opens a new screen for any question about your training; each gets a generated screen whose numbers come from tool results. The question shows as a small caption under the screen's title. Change this screen (the pencil) edits the one you're on.
11. **Say it instead of typing.** At the gym your hands are busy, so the Ask box and workout mode's "What changed" have a mic. Tap it and speak ("my knee is sore today", "the bench is taken"): the browser's own speech recognition (Web Speech API, no service, no dependency) writes the words into the input as you speak, and the final result is sent exactly as if typed. The mic turns red and pulses while it listens; a blocked microphone or silence gets a short message. Browsers without recognition (Firefox) don't show the mic (`src/components/VoiceButton.tsx`).

What the model writes and what it doesn't:

- **The model writes** the program (lifts, sets × reps, day names), home widgets, mid-workout changes (which lifts to drop or swap), the summary and next-time screens, the layout of each answer, tool arguments, section names and follow-up questions.
- **The app writes** in React:
  - the greeting on home, and the blocks the Today widget places (`TodayCard`);
  - workout mode itself: lift pages, set rows, the rest countdown;
  - the blocks the model places (charts, set tables, the summary card).

  The rule calls for next time, and every weight, come from tools.
- **Weights come from your log.** Suggested weights, PRs, volume, comparisons and next-time weights all come from the log. A new lift starts with no suggested weight.

## The look: a training notebook

Lifters have always logged sets in paper notebooks, so Spotter looks like one that answers back: dotted paper, navy ink, hand-drawn outlines, a red pen for records and warnings.

- **Numbers stay clean.** Headings, labels and notes are handwritten (Kalam), but every number is set in Atkinson Hyperlegible Next with tabular figures. Kalam is loaded without its digits, so even a number inside a handwritten label ("Bench Press best e1RM", "+2.5 kg: you hit every rep") falls back to the legible face.
- **Logging like paper.** kg and reps sit on fill-in lines in a ruled table; a done set gets a pen tick and a highlighter stroke.
- **The rest timer is a sticky note.** On phones it is a slim strip above the Ask button (while it counts or shows "rest's up", the list gets extra room underneath for the last set); on desktop it sits in the side panel.
- **Home is a page of your own widgets.** The greeting and the Today widget come first, with three short question chips beside them on desktop. Under them are the widgets, each a small card with its own ink outline and a pencil to change it. A new widget gets a highlighter stroke on its title.
- **Records get circled.** A PR value and the latest PR on a chart get a red pen loop.
- **Every lift is drawn.** Each exercise has an ink stick-figure sketch of how it moves, the kind a coach scribbles in a margin: it loops between the start and end pose, with a red-pen arrow for the working direction (a straight edge for a plank hold). It sits by each lift in the workout (tap it to enlarge), on swap alternatives, large next to the form steps, and small on PR rows. With reduced motion it is a still strip of both poses. 17 patterns with their variants, plus a generic fallback no catalog lift needs (squat, front and goblet squat, hinge and back extension, lunge, hip thrust, flat and incline bench and the floor press, overhead press, row and seated row, pull-up and pulldown, curl and hammer curl, triceps pushdown, overhead extension, skull crusher, kickback and dips, lateral and front raise, shrug and upright row, farmer's carry, calf raise, leg press, leg extension and curl, plank, hanging raise and crunch) are built from fixed bone lengths with two-bone IK, so limbs never stretch between poses and the bar stays over mid-foot on squats and deadlifts (`src/lib/movements.ts`). Standing arm and shoulder lifts face the viewer, so the moving arm and the weight read even at 40 px. Every catalog lift is hand-mapped to one in `data/exercises.json` (`sketch`), and the equipment drawn (plate, dumbbell, cable) comes from the catalog.
- **Workout mode.** Start workout (on home, or the button under the progress ring on the workout screen) opens a full-screen page for the gym: one lift at a time with its sketch large and animating, the target and the suggested weight from the overload rule, last time's numbers, and big set rows with ± steppers (a new weight carries on to the sets after it) and a large tick. A tick logs the set through the same `log_set` tool and turns the page into a rest countdown with −15, +15, Skip and what comes next (the next set, or the next lift with its sketch); when it ends the phone buzzes and the page flashes, no sound. Swipe or Prev/Next between lifts, jump from the list of lifts (beside the page on desktop), or swap a lift without leaving. The session clock, the current lift, the rest and the dialled-in weights are kept in this browser's storage, so they survive a reload (if the browser refuses the write, a warning says the log isn't being saved); minimise it to a bar and resume from anywhere. Finish appears once a set is logged and opens the summary screen (written by the model, with a fixed program as the fallback). Ask opens the change card described above. The screen stays awake through the Wake Lock API where the browser has it. Logging, rest and moving between lifts need no model call; the model reaches the mode through `WorkoutProgress`, which carries the button.
- **Charts are pencil on graph paper.** The graph-paper cells line up with the labelled values.
- **Plates are drawn too.** In workout mode, tap the weight on a barbell lift and the sketch turns into the bar's sleeve with each plate inked in and its weight under it, plus the sentence a training partner would say: "20 kg bar + 25 + 10 + 2.5 each side". It follows the set that is up next, and your own bar and plates.

## Bring your history, kg or lb, offline

- **Import from Strong or Hevy.** "Import from Strong or Hevy" on the welcome card or in the data menu opens a sheet: drop or pick the CSV the app exports. It is parsed in the browser (nothing is uploaded, no model). The preview shows the workouts, sets, date range, the unit, what was left out (warm-ups, timed and cardio sets, rest-timer and note rows), and every lift with how it matched the catalog: exact name, an alias table of Strong and Hevy names ("Bench Press (Barbell)", "Triceps Pushdown (Cable - Straight Bar)", "Seated Cable Row - V Grip (Cable)"), or a fuzzy word match marked "Close match, check it". Each lift has a picker to fix the match. Lifts that match nothing are kept as your own lifts with the plain sketch; their history, records and charts work like any other. Confirming replaces the demo data and the demo program with it (or, once you have your own log, adds to it or replaces it). Two sample files (`public/samples/`) let anyone try it without an export.
- **The formats, checked against real files.** Neither app publishes a column spec, so the parser was checked against export files people committed to public repos and against open-source importers (sources are cited at the top of `src/lib/import/formats.ts`). Columns are found by header name. It reads Strong's iOS layout (comma, `Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE`, no unit column), its Android layout (`;`, every field quoted, `"Weight (kg)"` or `"Weight (lbs)"`), the older Android layout with `Weight Unit` per row, and Hevy's `workout_data.csv` (`weight_kg` or `weight_lbs`, dates like `5 Dec 2025, 11:37`). Strong's `W`/`D`/`F` set orders, `Rest Timer` and `Note` rows, Hevy's `warmup`/`dropset`/`failure` set types, quoted notes with commas and line breaks, CRLF and a BOM are handled.
- **Unit detection.** Hevy and Strong's Android exports name their unit. Strong's iOS export doesn't, so Spotter guesses from the loads (82.5 and 61.25 read as kg; 135, 185 and 225, or a 300 lb deadlift, read as lb), says why, shows the heaviest squat in that unit so a wrong guess stands out, and lets you switch it.
- **kg or lb.** Units, plates & export (data menu) switches the whole app. The log is always stored in kg; the tools return every number and label already in your unit (`src/lib/units.ts` wraps the tool provider), so the model never converts. Steppers move 2.5 kg or 5 lb (bigger program steps become 10 lb), suggested loads snap to whole 5 lb, and `log_set` weights are turned back into kg exactly, so 225 lb stays 225 lb.
- **Plate calculator.** The same sheet sets your bar (20, 15 or 10 kg; 45, 35 or 25 lb) and which plates you have (25 to 1.25 kg, 45 to 2.5 lb). If your plates can't make a weight exactly, it says how close it gets. The model can draw it too, as the `PlateMath` block.
- **A program from your history.** After an import with no program of your own, the sheet offers "Build my program from this history" (the Today widget on home offers it too). The browser sends the model the workouts you repeat in the last 8 weeks, as a ready `program_draft` days array: each workout's name, its usual lifts in order with their median SETSxREPS, in weekday order, plus how often you train. Lifts that aren't in the catalog are left out and named. The model writes the program screen; you edit and save it as usual, and today's plan follows it from then on, with weights from your imported sets.
- **Light weeks are deloads.** An imported workout where most lifts (at least two) top out under 85% of their heaviest top set in the 3 sessions before it is marked as a deload, so charts draw it hollow and trends skip it, like the demo's deload. The Strong sample's light week (Nov 2 to 6) is marked; the Hevy sample has none.
- **Export.** Download CSV writes Strong's Android column layout with the weight unit in the header, so Spotter (or another Strong importer) reads it back; JSON backup writes the whole log and settings, and the import sheet restores it. Reading your own export back skips the workouts already in the log (same day, lifts and set count).
- **Installable and offline.** A web app manifest (standalone, paper colours, notebook-style icons drawn by `scripts/make-icons.mjs`) and a hand-written service worker (`public/sw.js`): the page is network-first with a cached copy, Next's hashed build files, fonts and icons are cache-first, and the files of the first visit are cached as soon as the worker is ready. With the log in localStorage, home, workout mode, logging sets and pinned screens work with no network; a question asked offline gets a note saying so. An "Offline" tag shows in the top bar or the side rail.

Checked end to end on the production build, phone 390 px and desktop: import each sample and see the history, records and charts; switch to lb and back; the plates in workout mode; reload offline and log a set; export, then import the export.

Fonts are self-hosted (Kalam, SIL OFL, in `src/app/fonts/`; Atkinson Hyperlegible Next, SIL OFL, bundled at build time by `next/font`). The outlines are wobbled by one SVG filter, never the text.

## How it works

- **Screens, not messages.** The model writes one OpenUI Lang program per question. The question shows as a small caption in the screen's header, and a single Ask button opens the input. It streams into the main view as a full screen with `root = Screen(...)`. While it streams, the app renders every finished statement right away, so each `Query` runs as soon as its line is complete and the screen fills in with real data before the reply ends.
- **The model picks the layout.** The prompt gives small patterns (bind a Query, log through a `$binding`, a Mutation behind a button, two columns) and rules for choosing a layout, not whole screens. The workout screen is the exception: it is one full example because the logging wiring must be exact. On desktop, `Columns` puts the big block (set list, chart) next to a side panel (progress, rest timer, stats); on a phone the side panel comes after the big block, so the progress card (with Start and Finish) sits below the exercises.
- **Checked in code before it is shown.** Every reply goes through `guardProgram` (`src/lib/program-text.ts`). It removes, and logs, the following:
  - a `Stat` with a typed value instead of a tool stat;
  - `Text` or `Note` with training numbers (kg, reps, sets, %) or coaching phrases;
  - a `HealthNote` when the question mentions no pain;
  - a second Finish or Save button next to blocks that have their own;
  - a `RestTimer` on a screen with no set list (named or written inline), or a second one;
  - action steps that run nothing defined.

  An unknown tool, a missing `root` or a root that lists undefined blocks is fatal. The app then asks once more by itself, telling the model what was wrong, and shows an error if that fails too. A provider error partway through the stream, or a timeout (90 s on the server, 30 s with no output), ends in an error state rather than a half-built screen. Smaller repairs also run before rendering:
  - blocks the model wrote but never placed are put on the screen (a forgotten `HealthNote` goes first);
  - inline Queries move into their own statements;
  - typed titles are replaced with the tool's title;
  - a single block passed to `Section` is wrapped in a list.

  All of this is checked by `node scripts/check-text.ts`.
- **Ready-made stats and titles.** Tools return stats with their own label, value and short hint (`hist.stats.best` is "Back Squat best e1RM", `week.stats.sets` has a sets comparison as its hint), and a `screenTitle` ("Bench Press progress", "Quads without squats or lunges", "Finish Lower B", "Lower B saved"). The model writes `Stat(hist.stats.best)` and `Screen(hist.screenTitle, ...)`; when one tool answers the screen and the model typed its own title anyway, the client swaps in the tool's. Only screens that combine tools (a comparison) keep the model's title.
- **Live data.** Programs read data with `Query("get_today_plan" | "exercise_history" | "weekly_volume" | ...)` and write with `Mutation("log_set", {set: $set})`. Tools are a client-side `toolProvider` over the local log (`src/lib/tools.ts`).
- **Logging sets.** `SetLogger` writes the checked set into the `$set` binding and runs `Action([@Run(logSet), @Run(plan)])`, so the set is saved through the `log_set` mutation and the plan query refetches. The `log_set` tool emits an event that starts the `RestTimer`.
- **Pinned screens and widgets.** Pin saves the program text. Opening a pin renders it again with no model call, and its queries read your current data. A pin goes on home as a widget by swapping its root from `Screen` to `Widget`, and a widget opens as a screen the same way.
- **Reply kinds.** The browser tells the server what a reply is for: a screen, a home widget (rules for compact blocks, root `Widgets`), or a workout change (rules for `plan_adjustment`, plus the session's lifts and set counts). The guard checks each kind:
  - a widget reply must have a `Widget` root and loses buttons, follow-ups, set loggers, timers and notes;
  - a workout change must show a `plan_adjustment` Query in an `AdjustCard`;
  - a summary must contain `WorkoutSummary`.
- **New screen or change.** Ask always opens a new screen; there is no guessing between the two. "Change this screen" sends the current program as context, and the server forwards only the statements that differ (the model often repeats unchanged lines). The browser merges them with `mergeStatements`. The server logs how many statements the model wrote and how many it sent.
- **Swap.** Each exercise in the workout has a Swap menu with catalog alternatives for the same primary muscles, same movement and equipment first; picking one runs the `swap_exercise` mutation (only before any set of it is logged). Typing "swap front squat" gets a screen with the same alternatives (`swap_options` + `SwapList`). A lift named in a request about today ("swap squats") means the one in today's plan (Front Squat on Lower B) before the catalog's best match. A swapped-in lift starts from its own last top set; with no history, from a similar lift's e1RM (the lift it replaces first), scaled for the equipment and worked back to the target reps, rounded down; with nothing similar the weight field says "pick" instead of showing 0. Next-time advice skips a loaded lift logged at 0.
- **Finish.** "Finish workout" opens a summary: sets, kg lifted compared with the same lifts last time, PRs hit today, and each lift against last time. Its Save button runs `finish_workout`, which ends the session, and then asks for the next-time screen.
- **History, PRs, form.** "What did I do last time?" shows the last session lift by lift (`session_detail`). "What are my PRs?" shows the best e1RM per lift (`personal_records`). "How do I squat?" shows setup, steps and common mistakes from a short curated text set for 11 main lifts (`src/lib/form-guides.ts`), with its source line. Coaching phrases the model writes in Text or Note are removed by the guard. Other lifts show the wger description, or say there is no written guide when wger has none.
- **Deloads.** On progress charts the line follows working sessions only; deload sessions are hollow markers on a strip under the plot, and change and trend skip them.
- **Health line.** A question that mentions pain or injury should get a fixed `HealthNote` ("If pain persists, see a professional"). The prompt asks for it, and the guard removes it from any other screen. In the day 7 run the model wrote it but didn't place it; the repair now puts it first. Spotter doesn't diagnose.
- **Demo data and starting fresh.** The first visit explains that the log is demo data, with a "Start fresh" button that empties the log and opens the program builder. One "Demo data" control (sidebar on desktop, top bar on phones) can reset the demo or start fresh at any time.

Custom components (`src/lib/library.tsx`): `Screen`, `Columns`, `Section`, `StatRow`/`Stat`, `Text`, `Note`, `HealthNote`, `FollowUps`, `Button`, `Widget`/`Widgets`, `TodayCard`, `AdjustCard`, `AdviceList`, `ProgramEditor`, `WorkoutProgress`, `SetLogger`, `RestTimer`, `SwapList`, `WorkoutSummary`, `ProgressChart`, `MuscleVolume`, `WeekStrip`, `SessionList`, `SessionDetail`, `RecordList`, `ExerciseCard`, `FormGuide`, `MovementSketch` (the workout, swap, form, PR and exercise blocks already draw it; the model can place it elsewhere), `PlateMath` (plates per side for a weight from a tool). The system prompt is generated from this library (`npm run spec` writes `src/generated/spec.json`) plus tool specs, rules and patterns (`src/lib/prompt.ts`, `src/lib/examples.ts`).

Tools: `get_today_plan` (optional `minutes` budget), `exercise_history`, `weekly_volume`, `personal_records`, `list_recent_sessions`, `session_detail`, `workout_summary`, `swap_options`, `search_exercises`, `exercise_info`, `form_guide`, `program_draft`, `plan_adjustment`, `next_session_advice`, and the mutations `log_set`, `swap_exercise`, `finish_workout`, `edit_program`, `save_program`, `apply_adjustment`, `undo_adjustment`, `apply_advice`.

Test runs with what the model got right and wrong: [evals-day10.md](evals-day10.md) (import continuity, pain in code, instant finish, home widgets), [evals-day8.md](evals-day8.md) (home widgets, workout changes, summary and next time, Q10 and the three edits), [evals-day7.md](evals-day7.md) (program builder, 10 of the 11 questions, guard and failure tests) and [evals-day2.md](evals-day2.md) (all 11 questions and 3 edits).

## What's real and what's demo

| | |
|---|---|
| Training log | **Demo data.** About 8 weeks of generated history for one demo lifter ("Alex") on a 4-day upper/lower split: progressive overload with noise, a bench stall, a missed week of squats, a deload two weeks ago and a bench PR this week. Dates are relative to today, and an old demo log is regenerated on the next visit (your own program is kept). It is labelled "Demo data" in the app and can be reset. |
| Your program and sets you log | Real. Stored in your browser's localStorage, together with the demo history (or alone after "Start fresh" or an import). If the browser refuses to save, a warning says so. The log stays in the browser. The server gets the question, the current screen's program and the active program's day list as context for the model; a workout change also sends today's lifts and set counts, and "Build my program from this history" sends the workout names with each lift's median sets × reps. |
| Imported history | Real: your Strong or Hevy export, parsed in the browser. The two sample exports in `tests/fixtures/` (also offered in the app) are handmade: generated workouts for a made-up lifter, with no real names. |
| Form notes | Written for this app: general technique cues for 11 lifts, labelled as such on screen. Not personal coaching. |
| Exercise catalog | Real. 128 common lifts from the [wger](https://wger.de) exercise database (CC-BY-SA 4.0), snapshot in `data/exercises.json`, built by `npm run catalog`. Display names, muscle groups and equipment were corrected by hand for some entries. |
| Screens | Written live by the model:<br>- answers to questions<br>- the program screen<br>- widgets you ask for<br>- workout changes<br>- the summary and next time<br><br>Fixed:<br>- the home greeting<br>- workout mode<br>- the default widgets (Today and three more)<br>- the fallback summary (tagged "fixed summary") |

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

Checks (plain Node, no test runner): `node scripts/check-text.ts` for the program-text helpers and sketches, `node scripts/check-program.ts` for fitting a program to minutes and equipment, `node scripts/check-import.ts` for CSV parsing, unit conversion, name matching, plate math and export round trips against the fixtures in `tests/fixtures/`.

The key stays on the server: the browser calls `/api/screen`, which streams the model's reply. Development was done with `qwen3-next-80b-instruct`.

## Known limits

- The model's choices can be off (over-cautious pain changes; see the day 8 eval).
- The first weight for a lift with no history uses fixed equipment ratios (barbell to one dumbbell 0.4, to a machine 0.8, same equipment 0.9), not per-lift strength data, so it is a conservative guess to adjust after the first set.
- Deload marking is a rule on top sets; a week with lighter lifts for another reason (a new variation, an injury) can be marked too.
- A program from history copies the workouts you repeated in the last 8 weeks; lifts not in the catalog (the Hevy sample's "Hip Adduction (Machine)") are left out of it.
- The pain map is a fixed list per body part; a lift it doesn't know about is judged by its movement pattern only.
- Movement sketches are one figure per pattern or variant, so close lifts share a drawing (barbell and EZ-bar curl, pushdown and rope pushdown, calf raise standing and seated), and the wobbly ink filter has only been checked in Chromium.
- Vibration and Wake Lock depend on the browser (no vibration on iPhone Safari).
- Import keeps sets with weight × reps; timed and cardio sets are counted and left out. Strong's iOS export doesn't name its unit, so that one is a guess you can correct.
- Unit switches convert at display: demo data logged in kg shows as 176.5 lb, not a round number.
- Offline needs one online visit after the service worker installs; the service worker is only registered in production builds. Everything stays in one browser.
