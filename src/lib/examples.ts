// Small patterns for the system prompt (toolExamples). Fragments, not whole screens:
// the model picks the screen and the layout itself.

export const PATTERNS = [
  `### Pattern: bind a Query to components
A Query runs in the app; pass its result (or a field of it) to components. Labels and subtitles come from tool fields.
hist = Query("exercise_history", {exercise: "bench"}, {exercise: {name: ""}, points: []})
chart = ProgressChart(hist)
best = Stat(hist.stats.best)
change = Stat(hist.stats.change)
root = Screen(hist.screenTitle, hist.subtitle, [...])`,

  `### Pattern: ready-made Stats from a tool (label, value and hint come from the data)
week = Query("weekly_volume", {}, {stats: {}, muscles: [], days: []})
nums = StatRow([Stat(week.stats.sessions), Stat(week.stats.sets), Stat(week.stats.volume)])`,

  `### Pattern: a past workout is one SessionDetail (it has its own stats and every lift)
last = Query("session_detail", {ago: 0}, {found: false, lifts: []})
detail = SessionDetail(last)`,

  `### Pattern: list over a Query result
recs = Query("personal_records", {limit: 10}, {records: [], stats: {}})
recStats = StatRow([Stat(recs.stats.recent), Stat(recs.stats.lifts)])
list = RecordList(recs.records)
cards = @Each(found.results, "e", ExerciseCard(e))`,

  `### Example: the workout screen ("What should I do today?"). Logging needs exactly this wiring and this root.
SetLogger writes the checked set into $set, then runs saveSet. The same for swaps through $swap.
root = Screen(plan.day, plan.dateLabel, [body, more])
plan = Query("get_today_plan", {}, {day: "", dateLabel: "", exercises: []})
$set = null
logSet = Mutation("log_set", {set: $set})
saveSet = Action([@Run(logSet), @Run(plan)])
$swap = null
swapEx = Mutation("swap_exercise", {swap: $swap})
doSwap = Action([@Run(swapEx), @Run(plan)])
lifts = Section("Exercises", @Each(plan.exercises, "ex", SetLogger(ex, $set, saveSet, $swap, doSwap)))
progress = WorkoutProgress(plan)
timer = RestTimer()
body = Columns([lifts], [progress, timer])
more = FollowUps(["Swap an exercise", "How's my squat going?"])`,

  `### Example: a program screen ("Build me a 2-day full-body program, barbell and dumbbells, 60 minutes"). YOU write the program in the program_draft Query: real exercise names from the catalog, SETSxREPS per lift, fitting the minutes they gave (a lift with 3 sets is about 6-8 min), only equipment they have. Copy a routine the lifter gives as it is. Wire it exactly like this.
root = Screen(draft.screenTitle, draft.subtitle, [editor, more])
draft = Query("program_draft", {name: "Full body 2-day", goal: "2 days, barbell and dumbbells, 60 min", equipment: "barbell, dumbbells, bench", minutes: 60, days: [{name: "Day A", lifts: ["Back Squat 4x6", "Bench Press 4x6", "Barbell Row 3x8", "Dumbbell Romanian Deadlift 3x10", "Lateral Raise 3x15", "Dumbbell Curl 3x12"]}, {name: "Day B", lifts: ["Deadlift 3x5", "Overhead Press 4x6", "One-Arm Dumbbell Row 3x10", "Bulgarian Split Squat 3x8", "Incline Dumbbell Press 3x10", "Overhead Dumbbell Extension 3x12"]}]}, {days: []})
$edit = null
editProgram = Mutation("edit_program", {edit: $edit})
doEdit = Action([@Run(editProgram), @Run(draft)])
saveProgram = Mutation("save_program", {})
doSave = Action([@Run(saveProgram), @Run(draft)])
editor = ProgramEditor(draft, $edit, doEdit, doSave)
more = FollowUps(["Make day 2 shorter", "What should I do today?"])`,

  `### Pattern: next time (after a workout is saved, "what should I change next time?"). The weights and calls come from the tool.
advice = Query("next_session_advice", {}, {lifts: [], stats: {}})
applyAdvice = Mutation("apply_advice", {})
calls = StatRow([Stat(advice.stats.add), Stat(advice.stats.repeat), Stat(advice.stats.deload)])
list = AdviceList(advice, Action([@Run(applyAdvice), @Run(advice)]))
root = Screen(advice.screenTitle, advice.subtitle, [...])`,

  `### Pattern: swap screen
opts = Query("swap_options", {exercise: "front squat"}, {from: {name: ""}, options: []})
$swap = null
swapEx = Mutation("swap_exercise", {swap: $swap})
picker = SwapList(opts, $swap, Action([@Run(swapEx)]))`,

  `### Pattern: pain or injury (no advice in your own words)
safety = HealthNote()
opts = Query("search_exercises", {muscle: "Quads", exclude_pattern: "squat, lunge"}, {results: []})
optsSec = Section("Without squats or lunges", @Each(opts.results, "e", ExerciseCard(e)))`,

  `### Pattern: a Mutation behind a button (the summary card has its own Save button)
sum = Query("workout_summary", {}, {lifts: [], prs: []})
save = Mutation("finish_workout", {})
card = WorkoutSummary(sum, Action([@Run(save), @Run(sum)]))
prs = RecordList(sum.prs)`,

  `### Pattern: two columns
body = Columns([chart, lastSec], [stats])`,
];
