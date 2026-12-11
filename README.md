# Spotter

A strength-training log you set up by describing how you train. The model (writing [OpenUI Lang](https://www.openui.com)) turns that into your program as an editable screen. The app then runs it in the gym and answers questions about your log with generated screens.

Built for the Burn The Chat buildathon (Application track).

![Day 7: program builder, workout mode, rest, summary and generated screens](shots/day7-sheet.jpg)

## The main flow

1. **Describe your training.** A fresh log opens on the program builder. Type "3 days a week, dumbbells and a bench, 45 minutes" or paste your own routine ("Push: bench press 4x6, overhead press 3x8, …").
2. **The model writes the program, the tools check it.** The model writes the days, the lifts and the sets × reps into one `program_draft` Query and wires a `ProgramEditor`:
   - The tool matches every lift to the exercise catalog and leaves out names it can't find, with a warning.
   - It warns about a lift that needs equipment you didn't name.
   - It fills in rest times and weight steps, and estimates the minutes per day.
3. **Change it by tapping or by asking.**
   - Taps go through the `edit_program` Mutation with no model call: sets and reps steppers, Swap (alternatives that fit your equipment), remove, and "+ Add a lift". Taps survive a reload.
   - "Change this screen" takes a sentence ("make day 2 shorter", "swap bench for dumbbell press"). The model sends back only the statement that changed, and your taps are applied again on top of it (as long as the program keeps its name).
4. **Use this program.** `save_program` makes it the active program in this browser. Today's plan, the overload rule, home and workout mode all follow it. The demo log keeps its own upper/lower program, and "Or use the sample upper / lower program" adopts it on a fresh log.
5. **Train.** Start workout opens workout mode: one lift at a time, big set rows, a rest countdown after each tick, and Finish once a set is logged. Finish leads to the summary, where Save runs `finish_workout`. After that, `log_set` refuses to reopen the saved session.
6. **Ask about it.** "How's my bench going?", "How much did I train this week?", "My knee hurts, what can I do on leg day?" each get a generated screen whose numbers come from tool results.

What the model writes and what it doesn't:

- **The model writes** the program (lifts, sets × reps, day names), the layout of each answer, the tool arguments, section names and follow-up questions.
- **The app writes** home, workout mode and the workout summary. They are React components, and the model reaches them through `WorkoutProgress` and `WorkoutSummary`.
- **Weights come from your log.** Suggested weights, PRs, volume and the comparisons all come from the log. A new lift starts with no suggested weight.

## The look: a training notebook

Lifters have always logged sets in paper notebooks, so Spotter looks like one that answers back: dotted paper, navy ink, hand-drawn outlines, a red pen for records and warnings.

- **Numbers stay clean.** Headings, labels and notes are handwritten (Kalam), but every number is set in Atkinson Hyperlegible Next with tabular figures. Kalam is loaded without its digits, so even a number inside a handwritten label ("Bench Press best e1RM", "+2.5 kg: you hit every rep") falls back to the legible face.
- **Logging like paper.** kg and reps sit on fill-in lines in a ruled table; a done set gets a pen tick and a highlighter stroke.
- **The rest timer is a sticky note.** On phones it is a slim strip above the Ask button (while it counts or shows "rest's up", the list gets extra room underneath for the last set); on desktop it sits in the side panel.
- **Home is a notebook spread.** On desktop, today's workout, this week and the last workout sit on the left page; the questions and recent records on the right. On a phone they stack, with the questions right after this week. Home reads the log directly, with no model call.
- **Records get circled.** A PR value and the latest PR on a chart get a red pen loop.
- **Every lift is drawn.** Each exercise has an ink stick-figure sketch of how it moves, the kind a coach scribbles in a margin: it loops between the start and end pose, with a red-pen arrow for the working direction (a straight edge for a plank hold). It sits by each lift in the workout (tap it to enlarge), on swap alternatives, large next to the form steps, and small on PR rows. With reduced motion it is a still strip of both poses. 17 patterns with their variants, plus a generic fallback no catalog lift needs (squat, front and goblet squat, hinge and back extension, lunge, hip thrust, flat and incline bench, overhead press, row and seated row, pull-up and pulldown, curl and hammer curl, triceps pushdown, overhead extension, skull crusher, kickback and dips, lateral and front raise, shrug and upright row, farmer's carry, calf raise, leg press, leg extension and curl, plank, hanging raise and crunch) are built from fixed bone lengths with two-bone IK, so limbs never stretch between poses and the bar stays over mid-foot on squats and deadlifts (`src/lib/movements.ts`). Standing arm and shoulder lifts face the viewer, so the moving arm and the weight read even at 40 px. Every catalog lift is hand-mapped to one in `data/exercises.json` (`sketch`), and the equipment drawn (plate, dumbbell, cable) comes from the catalog. All of them on one sheet at 200 px and 40 px: [shots/day6-movements.jpg](shots/day6-movements.jpg).
- **Workout mode.** Start workout (on home, or the button under the progress ring on the workout screen) opens a full-screen page for the gym: one lift at a time with its sketch large and animating, the target and the suggested weight from the overload rule, last time's numbers, and big set rows with ± steppers (a new weight carries on to the sets after it) and a large tick. A tick logs the set through the same `log_set` tool and turns the page into a rest countdown with −15, +15, Skip and what comes next (the next set, or the next lift with its sketch); when it ends the phone buzzes and the page flashes, no sound. Swipe or Prev/Next between lifts, jump from the list of lifts (beside the page on desktop), or swap a lift without leaving. The session clock, the current lift, the rest and the dialled-in weights are kept in this browser's storage, so they survive a reload (if the browser refuses the write, a warning says the log isn't being saved); minimise it to a bar and resume from anywhere. Finish appears once a set is logged and opens the summary screen (a fixed program, no model call) to save. The screen stays awake through the Wake Lock API where the browser has it. No model call is needed; the model reaches it through `WorkoutProgress`, which carries the button. Run end to end on the production build: [shots/day6-sheet.jpg](shots/day6-sheet.jpg).
- **Charts are pencil on graph paper.** The graph-paper cells line up with the labelled values.

Latest polish (home spread, timer strip, tool titles): [shots/day4-sheet.jpg](shots/day4-sheet.jpg). Movement sketches in the app: [shots/day5-sheet.jpg](shots/day5-sheet.jpg). Workout mode: [shots/day6-sheet.jpg](shots/day6-sheet.jpg).

Fonts are self-hosted (Kalam, SIL OFL, in `src/app/fonts/`; Atkinson Hyperlegible Next, SIL OFL, bundled at build time by `next/font`). The outlines are wobbled by one SVG filter, never the text. Before and after: [shots/day3-before-after.jpg](shots/day3-before-after.jpg).

## How it works

- **Screens, not messages.** The model writes one OpenUI Lang program per question. The question shows above the screen as a small "asked: …" line, and a single Ask button opens the input. It streams into the main view as a full screen with `root = Screen(...)`. While it streams, the app renders every finished statement right away, so each `Query` runs as soon as its line is complete and the screen fills in with real data before the reply ends.
- **The model picks the layout.** The prompt gives small patterns (bind a Query, log through a `$binding`, a Mutation behind a button, two columns) and rules for choosing a layout, not whole screens. The workout screen is the exception: it is one full example because the logging wiring must be exact. On desktop, `Columns` puts the big block (set list, chart) next to a side panel (progress, rest timer, stats); on a phone the side panel comes after the big block, so the progress card (with Start and Finish) sits below the exercises.
- **Checked in code before it is shown.** Every reply goes through `guardProgram` (`src/lib/program-text.ts`). It removes, and logs, the following:
  - a `Stat` with a typed value instead of a tool stat;
  - `Text` or `Note` with training numbers (kg, reps, sets, %) or coaching phrases;
  - a `HealthNote` when the question mentions no pain;
  - a second Finish or Save button next to blocks that have their own;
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
- **Pinned screens.** Pin saves the program text. Opening a pin renders it again with no model call; its queries read your current data.
- **New screen or change.** Ask always opens a new screen. "Change this screen" sends the current program as context, and the server forwards only the statements that differ (the model often repeats unchanged lines). The browser merges them with `mergeStatements`. The server logs how many statements the model wrote and how many it sent.
- **Swap.** Each exercise in the workout has a Swap menu with catalog alternatives for the same primary muscles, same movement and equipment first; picking one runs the `swap_exercise` mutation (only before any set of it is logged). Typing "swap front squat" gets a screen with the same alternatives (`swap_options` + `SwapList`).
- **Finish.** "Finish workout" opens a summary: sets, kg lifted compared with the same lifts last time, PRs hit today, and each lift against last time. Its Save button runs `finish_workout`, which ends the session.
- **History, PRs, form.** "What did I do last time?" shows the last session lift by lift (`session_detail`). "What are my PRs?" shows the best e1RM per lift (`personal_records`). "How do I squat?" shows setup, steps and common mistakes from a short curated text set for 11 main lifts (`src/lib/form-guides.ts`), with its source line. Coaching phrases the model writes in Text or Note are removed by the guard. Other lifts show the wger description, or say there is no written guide when wger has none.
- **Deloads.** On progress charts the line follows working sessions only; deload sessions are hollow markers on a strip under the plot, and change and trend skip them.
- **Health line.** A question that mentions pain or injury should get a fixed `HealthNote` ("If pain persists, see a professional"). The prompt asks for it, and the guard removes it from any other screen. In the day 7 run the model wrote it but didn't place it; the repair now puts it first. Spotter doesn't diagnose.
- **Demo data and starting fresh.** The first visit explains that the log is demo data, with a "Start fresh" button that empties the log and opens the program builder. One "Demo data" control (sidebar on desktop, top bar on phones) can reset the demo or start fresh at any time.

Custom components (`src/lib/library.tsx`): `Screen`, `Columns`, `Section`, `StatRow`/`Stat`, `Text`, `Note`, `HealthNote`, `FollowUps`, `Button`, `ProgramEditor`, `WorkoutProgress`, `SetLogger`, `RestTimer`, `SwapList`, `WorkoutSummary`, `ProgressChart`, `MuscleVolume`, `WeekStrip`, `SessionList`, `SessionDetail`, `RecordList`, `ExerciseCard`, `FormGuide`, `MovementSketch` (the workout, swap, form, PR and exercise blocks already draw it; the model can place it elsewhere). The system prompt is generated from this library (`npm run spec` writes `src/generated/spec.json`) plus tool specs, rules and patterns (`src/lib/prompt.ts`, `src/lib/examples.ts`).

Tools: `get_today_plan` (optional `minutes` budget), `exercise_history`, `weekly_volume`, `personal_records`, `list_recent_sessions`, `session_detail`, `workout_summary`, `swap_options`, `search_exercises`, `exercise_info`, `form_guide`, `program_draft`, and the mutations `log_set`, `swap_exercise`, `finish_workout`, `edit_program`, `save_program`.

Test runs with what the model got right and wrong: [docs/evals-day7.md](docs/evals-day7.md) (program builder, 10 of the 11 questions, guard and failure tests) and [docs/evals-day2.md](docs/evals-day2.md) (all 11 questions and 3 edits).

## What's real and what's demo

| | |
|---|---|
| Training log | **Demo data.** About 8 weeks of generated history for one demo lifter ("Alex") on a 4-day upper/lower split: progressive overload with noise, a bench stall, a missed week of squats, a deload two weeks ago and a bench PR this week. Dates are relative to today, and an old demo log is regenerated on the next visit (your own program is kept). It is labelled "Demo data" in the app and can be reset. |
| Your program and sets you log | Real. Stored in your browser's localStorage, together with the demo history (or alone after "Start fresh"). If the browser refuses to save, a warning says so. The log stays in the browser: the server gets the question, the current screen's program and the active program's day list, as context for the model. |
| Form notes | Written for this app: general technique cues for 11 lifts, labelled as such on screen. Not personal coaching. |
| Exercise catalog | Real. 128 common lifts from the [wger](https://wger.de) exercise database (CC-BY-SA 4.0), snapshot in `data/exercises.json`, built by `npm run catalog`. Display names, muscle groups and equipment were corrected by hand for some entries. |
| Screens | Answers to questions and the program screen are written live by the model. Home, workout mode and the workout summary are fixed screens. |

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

The key stays on the server: the browser calls `/api/screen`, which streams the model's reply. Development was done with `qwen3-next-80b-instruct`.

## Known limits

The model's sets × reps can drift on edits (see P3 in the day 7 eval). Units are kg only, sketches are one per movement pattern, and everything stays in one browser.

## Credits

Exercise data: [wger](https://wger.de), CC-BY-SA 4.0. UI runtime: [OpenUI](https://github.com/thesysdev/openui). Fonts: [Kalam](https://fonts.google.com/specimen/Kalam) (Indian Type Foundry) and [Atkinson Hyperlegible Next](https://fonts.google.com/specimen/Atkinson+Hyperlegible+Next) (Braille Institute), both SIL Open Font License.
