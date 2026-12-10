// Example programs used in the system prompt (toolExamples).

export const TODAY_EXAMPLE = `root = Screen(plan.day, plan.dateLabel, [progress, lifts, finishBtn, timer, more])
plan = Query("get_today_plan", {}, {day: "", dateLabel: "", exercises: []})
$set = null
logSet = Mutation("log_set", {set: $set})
saveSet = Action([@Run(logSet), @Run(plan)])
progress = WorkoutProgress(plan)
lifts = Section("Exercises", @Each(plan.exercises, "ex", SetLogger(ex, $set, saveSet)))
finish = Mutation("finish_workout", {})
finishBtn = Button("Finish workout", Action([@Run(finish), @Run(plan)]), "secondary")
timer = RestTimer()
more = FollowUps(["How's my bench going?", "What did I do last time?"])`;

export const LIFT_EXAMPLE = `root = Screen("Squat progress", "Back squat · last 12 weeks", [chart, stats, last, more])
hist = Query("exercise_history", {exercise: "squat", weeks: 12}, {exercise: {name: ""}, points: []})
chart = ProgressChart(hist)
stats = StatRow([Stat("Best e1RM", hist.best.e1rmLabel, hist.best.label, "pr"), Stat("Change", hist.summary.changeLabel, hist.summary.changeHint, "accent"), Stat("Trend", hist.summary.trendLabel, hist.summary.trendHint)])
last = Section("Last session", [Text(hist.latest.label + ": " + hist.latest.sets, "muted")])
more = FollowUps(["Show my deadlift", "What are my PRs?"])`;

export const WEEK_EXAMPLE = `root = Screen(week.label, week.range, [stats, strip, muscles, sessions, more])
week = Query("weekly_volume", {weeks_ago: 0}, {label: "", range: "", muscles: [], days: [], sessionsList: []})
stats = StatRow([Stat("Workouts", week.sessionsLabel), Stat("Sets", week.sets, week.compare.label), Stat("Lifted", week.volumeLabel)])
strip = WeekStrip(week)
muscles = Section("Sets per muscle", [MuscleVolume(week)])
sessions = Section("Workouts", [SessionList(week.sessionsList)])
more = FollowUps(["Am I training legs enough?", "Compare with last week"])`;
