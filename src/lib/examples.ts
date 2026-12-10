// Small patterns for the system prompt (toolExamples). Fragments, not whole screens:
// the model picks the screen and the layout itself.

export const PATTERNS = [
  `### Pattern: bind a Query to components
A Query runs in the app; pass its result (or a field of it) to components. Labels and subtitles come from tool fields.
hist = Query("exercise_history", {exercise: "bench"}, {exercise: {name: ""}, points: []})
chart = ProgressChart(hist)
best = Stat(hist.stats.best)
change = Stat(hist.stats.change)
root = Screen("Bench progress", hist.subtitle, [...])`,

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
finishBtn = Button("Finish workout", Action([@ToAssistant("Finish my workout")]), "secondary")
body = Columns([lifts], [progress, timer, finishBtn])
more = FollowUps(["Swap an exercise", "How's my squat going?"])`,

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
