# Spotter

A strength-training log where the model (writing [OpenUI Lang](https://www.openui.com)) builds the screens of the daily loop:
- your program, from how you say you train;
- the widgets on your home page;
- the change card when something goes wrong mid-workout;
- the summary;
- the plan for next time.

The app checks every reply in code. Every weight comes from your log, through tools that run in the browser.

Built for the Burn The Chat buildathon (Application track).

![Day 8: home made of widgets, a mid-workout change on a phone, the summary and next time](shots/day8-sheet.jpg)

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
5. **Train.** Start workout opens workout mode: one lift at a time, big set rows, a rest countdown after each tick, and Finish once a set is logged.
6. **Change the workout mid-session.** Ask in workout mode takes "my knee hurts", "I only have 20 minutes left" or "the bench is taken".
   - The model gets today's lifts and set counts, and proposes a change in one `plan_adjustment` Query: lifts to drop or swap, fewer sets, equipment to avoid, or the minutes left.
   - The tool checks it against the session and leaves logged sets out of it.
   - An `AdjustCard` shows what changes, what stays, and what is left, with Apply and Undo (`apply_adjustment`, `undo_adjustment`).
   - A question that mentions pain gets the HealthNote. If the model leaves it out, the guard adds it.
7. **Finish.** Finish asks the model for the summary screen. If that reply fails or has no `WorkoutSummary`, a fixed program is shown instead. Save runs `finish_workout`; after that, `log_set` refuses to reopen the saved session.
8. **Next time.** Saving opens a model-written "Next" screen over `next_session_advice`. That tool's rule calls each lift add weight (every set hit its reps), deload 10% (reps missed twice at the same weight) or repeat. "Apply to my program" (`apply_advice`) makes those the starting weights of the next session.
9. **Home is yours.** Under the greeting and today's card, home is a grid of widgets. Each one is a stored OpenUI program (`root = Widget(...)`) that re-runs its Queries whenever home opens, with no model call.
   - "Put my squat chart and this week's volume on my home page" makes the model write one Widget per item, and each goes on home.
   - A widget can be moved, removed, opened as a full screen, or changed in place ("show 16 weeks instead", sent as a patch).
   - A pinned screen goes on home with one tap.
   - The demo starts with three default widgets, written by hand and marked as defaults in `src/lib/home-widgets.ts`.
10. **Ask about it.** "How's my bench going?", "How much did I train this week?" and "My knee hurts, what can I do on leg day?" each get a generated screen whose numbers come from tool results.

What the model writes and what it doesn't:

- **The model writes** the program (lifts, sets × reps, day names), home widgets, mid-workout changes (which lifts to drop or swap), the summary and next-time screens, the layout of each answer, tool arguments, section names and follow-up questions.
- **The app writes** in React:
  - the greeting and today's card on home;
  - workout mode itself: lift pages, set rows, the rest countdown;
  - the blocks the model places (charts, set tables, the summary card).

  The rule calls for next time, and every weight, come from tools.
- **Weights come from your log.** Suggested weights, PRs, volume, comparisons and next-time weights all come from the log. A new lift starts with no suggested weight.

## The look: a training notebook

Lifters have always logged sets in paper notebooks, so Spotter looks like one that answers back: dotted paper, navy ink, hand-drawn outlines, a red pen for records and warnings.

- **Numbers stay clean.** Headings, labels and notes are handwritten (Kalam), but every number is set in Atkinson Hyperlegible Next with tabular figures. Kalam is loaded without its digits, so even a number inside a handwritten label ("Bench Press best e1RM", "+2.5 kg: you hit every rep") falls back to the legible face.
- **Logging like paper.** kg and reps sit on fill-in lines in a ruled table; a done set gets a pen tick and a highlighter stroke.
- **The rest timer is a sticky note.** On phones it is a slim strip above the Ask button (while it counts or shows "rest's up", the list gets extra room underneath for the last set); on desktop it sits in the side panel.
- **Home is a page of your own widgets.** The greeting and today's card come first, with the questions beside them on desktop. Under them are the widgets, each a small card with its own ink outline and a pencil to change it. A new widget gets a highlighter stroke on its title.
- **Records get circled.** A PR value and the latest PR on a chart get a red pen loop.
- **Every lift is drawn.** Each exercise has an ink stick-figure sketch of how it moves, the kind a coach scribbles in a margin: it loops between the start and end pose, with a red-pen arrow for the working direction (a straight edge for a plank hold). It sits by each lift in the workout (tap it to enlarge), on swap alternatives, large next to the form steps, and small on PR rows. With reduced motion it is a still strip of both poses. 17 patterns with their variants, plus a generic fallback no catalog lift needs (squat, front and goblet squat, hinge and back extension, lunge, hip thrust, flat and incline bench, overhead press, row and seated row, pull-up and pulldown, curl and hammer curl, triceps pushdown, overhead extension, skull crusher, kickback and dips, lateral and front raise, shrug and upright row, farmer's carry, calf raise, leg press, leg extension and curl, plank, hanging raise and crunch) are built from fixed bone lengths with two-bone IK, so limbs never stretch between poses and the bar stays over mid-foot on squats and deadlifts (`src/lib/movements.ts`). Standing arm and shoulder lifts face the viewer, so the moving arm and the weight read even at 40 px. Every catalog lift is hand-mapped to one in `data/exercises.json` (`sketch`), and the equipment drawn (plate, dumbbell, cable) comes from the catalog. All of them on one sheet at 200 px and 40 px: [shots/day6-movements.jpg](shots/day6-movements.jpg).
- **Workout mode.** Start workout (on home, or the button under the progress ring on the workout screen) opens a full-screen page for the gym: one lift at a time with its sketch large and animating, the target and the suggested weight from the overload rule, last time's numbers, and big set rows with ± steppers (a new weight carries on to the sets after it) and a large tick. A tick logs the set through the same `log_set` tool and turns the page into a rest countdown with −15, +15, Skip and what comes next (the next set, or the next lift with its sketch); when it ends the phone buzzes and the page flashes, no sound. Swipe or Prev/Next between lifts, jump from the list of lifts (beside the page on desktop), or swap a lift without leaving. The session clock, the current lift, the rest and the dialled-in weights are kept in this browser's storage, so they survive a reload (if the browser refuses the write, a warning says the log isn't being saved); minimise it to a bar and resume from anywhere. Finish appears once a set is logged and opens the summary screen (written by the model, with a fixed program as the fallback). Ask opens the change card described above. The screen stays awake through the Wake Lock API where the browser has it. Logging, rest and moving between lifts need no model call; the model reaches the mode through `WorkoutProgress`, which carries the button. Run end to end on the production build: [shots/day6-sheet.jpg](shots/day6-sheet.jpg).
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
- **Pinned screens and widgets.** Pin saves the program text. Opening a pin renders it again with no model call, and its queries read your current data. A pin goes on home as a widget by swapping its root from `Screen` to `Widget`, and a widget opens as a screen the same way.
- **Reply kinds.** The browser tells the server what a reply is for: a screen, a home widget (rules for compact blocks, root `Widgets`), or a workout change (rules for `plan_adjustment`, plus the session's lifts and set counts). The guard checks each kind:
  - a widget reply must have a `Widget` root and loses buttons, follow-ups, set loggers, timers and notes;
  - a workout change must show a `plan_adjustment` Query in an `AdjustCard`;
  - a summary must contain `WorkoutSummary`.
- **New screen or change.** Ask always opens a new screen. "Change this screen" sends the current program as context, and the server forwards only the statements that differ (the model often repeats unchanged lines). The browser merges them with `mergeStatements`. The server logs how many statements the model wrote and how many it sent.
- **Swap.** Each exercise in the workout has a Swap menu with catalog alternatives for the same primary muscles, same movement and equipment first; picking one runs the `swap_exercise` mutation (only before any set of it is logged). Typing "swap front squat" gets a screen with the same alternatives (`swap_options` + `SwapList`).
- **Finish.** "Finish workout" opens a summary: sets, kg lifted compared with the same lifts last time, PRs hit today, and each lift against last time. Its Save button runs `finish_workout`, which ends the session, and then asks for the next-time screen.
- **History, PRs, form.** "What did I do last time?" shows the last session lift by lift (`session_detail`). "What are my PRs?" shows the best e1RM per lift (`personal_records`). "How do I squat?" shows setup, steps and common mistakes from a short curated text set for 11 main lifts (`src/lib/form-guides.ts`), with its source line. Coaching phrases the model writes in Text or Note are removed by the guard. Other lifts show the wger description, or say there is no written guide when wger has none.
- **Deloads.** On progress charts the line follows working sessions only; deload sessions are hollow markers on a strip under the plot, and change and trend skip them.
- **Health line.** A question that mentions pain or injury should get a fixed `HealthNote` ("If pain persists, see a professional"). The prompt asks for it, and the guard removes it from any other screen. In the day 7 run the model wrote it but didn't place it; the repair now puts it first. Spotter doesn't diagnose.
- **Demo data and starting fresh.** The first visit explains that the log is demo data, with a "Start fresh" button that empties the log and opens the program builder. One "Demo data" control (sidebar on desktop, top bar on phones) can reset the demo or start fresh at any time.

Custom components (`src/lib/library.tsx`): `Screen`, `Columns`, `Section`, `StatRow`/`Stat`, `Text`, `Note`, `HealthNote`, `FollowUps`, `Button`, `Widget`/`Widgets`, `AdjustCard`, `AdviceList`, `ProgramEditor`, `WorkoutProgress`, `SetLogger`, `RestTimer`, `SwapList`, `WorkoutSummary`, `ProgressChart`, `MuscleVolume`, `WeekStrip`, `SessionList`, `SessionDetail`, `RecordList`, `ExerciseCard`, `FormGuide`, `MovementSketch` (the workout, swap, form, PR and exercise blocks already draw it; the model can place it elsewhere). The system prompt is generated from this library (`npm run spec` writes `src/generated/spec.json`) plus tool specs, rules and patterns (`src/lib/prompt.ts`, `src/lib/examples.ts`).

Tools: `get_today_plan` (optional `minutes` budget), `exercise_history`, `weekly_volume`, `personal_records`, `list_recent_sessions`, `session_detail`, `workout_summary`, `swap_options`, `search_exercises`, `exercise_info`, `form_guide`, `program_draft`, `plan_adjustment`, `next_session_advice`, and the mutations `log_set`, `swap_exercise`, `finish_workout`, `edit_program`, `save_program`, `apply_adjustment`, `undo_adjustment`, `apply_advice`.

Test runs with what the model got right and wrong: [docs/evals-day8.md](docs/evals-day8.md) (home widgets, workout changes, summary and next time, Q10 and the three edits), [docs/evals-day7.md](docs/evals-day7.md) (program builder, 10 of the 11 questions, guard and failure tests) and [docs/evals-day2.md](docs/evals-day2.md) (all 11 questions and 3 edits).

## What's real and what's demo

| | |
|---|---|
| Training log | **Demo data.** About 8 weeks of generated history for one demo lifter ("Alex") on a 4-day upper/lower split: progressive overload with noise, a bench stall, a missed week of squats, a deload two weeks ago and a bench PR this week. Dates are relative to today, and an old demo log is regenerated on the next visit (your own program is kept). It is labelled "Demo data" in the app and can be reset. |
| Your program and sets you log | Real. Stored in your browser's localStorage, together with the demo history (or alone after "Start fresh"). If the browser refuses to save, a warning says so. The log stays in the browser: the server gets the question, the current screen's program and the active program's day list, as context for the model. |
| Form notes | Written for this app: general technique cues for 11 lifts, labelled as such on screen. Not personal coaching. |
| Exercise catalog | Real. 128 common lifts from the [wger](https://wger.de) exercise database (CC-BY-SA 4.0), snapshot in `data/exercises.json`, built by `npm run catalog`. Display names, muscle groups and equipment were corrected by hand for some entries. |
| Screens | Written live by the model:<br>- answers to questions<br>- the program screen<br>- widgets you ask for<br>- workout changes<br>- the summary and next time<br><br>Fixed:<br>- the home header and today's card<br>- workout mode<br>- the three default widgets<br>- the fallback summary |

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

The model's choices can be off (over-cautious pain changes, the wrong squat for "swap squats"; see the day 8 eval). Units are kg only, and everything stays in one browser.

## Credits

Exercise data: [wger](https://wger.de), CC-BY-SA 4.0. UI runtime: [OpenUI](https://github.com/thesysdev/openui). Fonts: [Kalam](https://fonts.google.com/specimen/Kalam) (Indian Type Foundry) and [Atkinson Hyperlegible Next](https://fonts.google.com/specimen/Atkinson+Hyperlegible+Next) (Braille Institute), both SIL Open Font License.
