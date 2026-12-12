// Tool descriptions for the system prompt. Pure data so the API route can import it.
// The implementations live in tools.ts and run in the browser.

import type { ToolSpec } from "@openuidev/lang-core";

const s = (type: string, description?: string) => (description ? { type, description } : { type });
const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: "object",
  properties,
  required,
});
const arr = (items: unknown) => ({ type: "array", items });

/** A ready-made Stat: pass it whole, e.g. Stat(hist.stats.best). */
const STAT = s("object", "ready-made Stat {label, value, hint, tone}: pass it whole as Stat(x.stats.name)");

const SCREEN_TITLE = s("string", "title for the whole screen: Screen(x.screenTitle, ...)");

const exerciseRef = s("string", "Exercise name as the lifter says it, e.g. 'bench', 'squat', 'Romanian Deadlift'");

export const TOOL_SPECS: ToolSpec[] = [
  {
    name: "get_today_plan",
    description:
      "Today's workout from the lifter's program, with suggested loads from progressive overload and last time's sets. Each item of exercises is passed whole to SetLogger. With minutes, only the lifts that fit that time are returned (compounds first) and skippedLabel names the rest.",
    inputSchema: obj({ minutes: s("number", "optional time budget, e.g. 30") }),
    outputSchema: obj({
      dateLabel: s("string"),
      day: s("string", "program day, e.g. 'Upper B'"),
      focus: s("string"),
      status: s("string", "ready | in progress | done"),
      lastTime: s("string"),
      estMinutes: s("number"),
      doneSets: s("number"),
      totalSets: s("number"),
      progressPct: s("number"),
      volumeKg: s("number"),
      timeLabel: s("string", "e.g. '3 of 6 lifts, ~30 min'"),
      skippedLabel: s("string", "empty unless minutes cut lifts"),
      exercises: arr(
        obj({
          id: s("string"),
          name: s("string"),
          muscles: s("string"),
          target: s("string"),
          note: s("string"),
          restSec: s("number"),
          doneSets: s("number"),
          totalSets: s("number"),
          canSwap: s("boolean"),
          alternatives: arr(obj({ name: s("string"), why: s("string") })),
          sets: arr(obj({ index: s("number"), prev: s("string"), kg: s("number"), reps: s("number"), done: s("boolean") })),
        }),
      ),
    }),
  },
  {
    name: "exercise_history",
    description:
      "One lift over time: top set and estimated 1RM (e1RM) per session, PR flags, trend. Deload weeks are flagged and left out of change, trend and latest. Pass the whole result to ProgressChart. Use subtitle or rangeLabel for the dates the data really covers.",
    inputSchema: obj({ exercise: exerciseRef, weeks: s("number", "how far back, default 12") }, ["exercise"]),
    outputSchema: obj({
      screenTitle: SCREEN_TITLE,
      found: s("boolean"),
      exercise: obj({ id: s("string"), name: s("string"), muscles: s("string") }),
      subtitle: s("string", "e.g. 'Back Squat · 14 sessions, Oct 16 – Dec 8'"),
      rangeLabel: s("string", "e.g. 'Oct 16 – Dec 8'"),
      points: arr(obj({ label: s("string"), topSet: s("string"), e1rm: s("number"), isPR: s("boolean"), deload: s("boolean") })),
      best: obj({ e1rm: s("number"), e1rmLabel: s("string"), topSet: s("string"), label: s("string") }),
      latest: obj({ e1rm: s("number"), e1rmLabel: s("string"), topSet: s("string"), label: s("string"), sets: s("string") }),
      stats: obj({ best: STAT, latest: STAT, change: STAT, trend: STAT }),
      summary: obj({
        sessions: s("number"),
        prCount: s("number"),
        changeKg: s("number"),
        changeLabel: s("string", "e.g. '+12.5 kg'"),
        changeHint: s("string"),
        changePct: s("number"),
        trend: s("string", "up | flat | down | new"),
        trendLabel: s("string", "Up | Steady | Down | New"),
        trendHint: s("string"),
      }),
    }),
  },
  {
    name: "weekly_volume",
    description:
      "Training volume for one calendar week (Mon-Sun): sessions, sets, kg lifted, hard sets per muscle group, which days were trained, and a fair comparison with the same point last week. Pass the whole result to MuscleVolume and WeekStrip.",
    inputSchema: obj({ weeks_ago: s("number", "0 = this week (default), 1 = last week") }),
    outputSchema: obj({
      screenTitle: SCREEN_TITLE,
      label: s("string"),
      range: s("string"),
      sessions: s("number"),
      plannedSessions: s("number"),
      sets: s("number"),
      volumeKg: s("number"),
      volumeLabel: s("string", "e.g. '18,450 kg'"),
      sessionsLabel: s("string", "e.g. '2 of 4'"),
      stats: obj({ sessions: STAT, sets: STAT, volume: STAT }),
      muscles: arr(obj({ muscle: s("string"), sets: s("number"), lastWeek: s("number") })),
      days: arr(obj({ day: s("string"), trained: s("boolean"), sets: s("number"), label: s("string") })),
      compare: obj({ lastWeekSets: s("number"), lastWeekToDateSets: s("number"), setsVsSamePointPct: s("number"), volumeVsSamePointPct: s("number"), label: s("string") }),
      sessionsList: arr(obj({ label: s("string"), day: s("string"), sets: s("number"), volumeKg: s("number") })),
    }),
  },
  {
    name: "personal_records",
    description: "Best estimated 1RM per exercise, heaviest first. recent = set in the last 14 days.",
    inputSchema: obj({ limit: s("number", "default 8") }),
    outputSchema: obj({
      screenTitle: SCREEN_TITLE,
      liftsLabel: s("string", "how many lifts are listed, e.g. '10 lifts' (each lift has one record)"),
      recentCount: s("number", "records set in the last 14 days"),
      subtitle: s("string"),
      recentLabel: s("string", "e.g. '2 new in the last 2 weeks'"),
      stats: obj({ recent: STAT, lifts: STAT }),
      records: arr(obj({ exercise: s("string"), topSet: s("string"), e1rm: s("number"), label: s("string"), recent: s("boolean") })),
    }),
  },
  {
    name: "list_recent_sessions",
    description: "Most recent workouts, newest first.",
    inputSchema: obj({ limit: s("number", "default 5") }),
    outputSchema: obj({
      sessions: arr(
        obj({ label: s("string"), day: s("string"), sets: s("number"), volumeKg: s("number"), minutes: s("number"), topLift: s("string"), exercises: s("string"), deload: s("boolean") }),
      ),
    }),
  },
  {
    name: "search_exercises",
    description:
      "Search the exercise catalog (wger). Filter by words, primary muscle (Chest, Lats, Traps, Shoulders, Biceps, Triceps, Quads, Hamstrings, Glutes, Calves, Abs) or region ('legs', 'arms', 'back', 'upper body', 'lower body', 'core'), equipment, and exclude a movement pattern (squat, hinge, lunge, horizontal push, vertical push, ...).",
    inputSchema: obj({
      query: s("string"),
      muscle: s("string"),
      equipment: s("string"),
      exclude_pattern: s("string", "movement patterns to leave out, comma separated, e.g. 'squat, lunge'"),
      pain: s("string", "a sore body part when the lifter mentions pain (knee, shoulder, lower back, elbow, wrist, hip); the app leaves out every lift that loads it"),
      limit: s("number", "default 6"),
    }),
    outputSchema: obj({
      screenTitle: SCREEN_TITLE,
      count: s("number"),
      results: arr(obj({ id: s("string"), name: s("string"), muscles: s("string"), equipment: s("string"), pattern: s("string"), inProgram: s("boolean") })),
    }),
  },
  {
    name: "exercise_info",
    description: "One exercise: muscles, equipment, how-to text from wger, the lifter's last sets and best e1RM. Pass the whole result to ExerciseCard.",
    inputSchema: obj({ exercise: exerciseRef }, ["exercise"]),
    outputSchema: obj({
      found: s("boolean"),
      name: s("string"),
      muscles: s("string"),
      equipment: s("string"),
      description: s("string"),
      lastDone: s("string"),
      bestE1rm: s("number"),
    }),
  },
  {
    name: "swap_options",
    description:
      "Alternatives from the catalog for one exercise: same primary muscles, same movement and equipment ranked first, excluding lifts already in today's workout. Pass options to SwapList.",
    inputSchema: obj({ exercise: exerciseRef, limit: s("number", "default 5"), pain: s("string", "a sore body part when the lifter mentions pain (knee, shoulder, lower back, elbow, wrist, hip); the app leaves out every lift that loads it") }, ["exercise"]),
    outputSchema: obj({
      screenTitle: SCREEN_TITLE,
      found: s("boolean"),
      from: obj({ name: s("string"), muscles: s("string"), equipment: s("string") }),
      canSwap: s("boolean"),
      status: s("string", "why a swap is not possible, else empty"),
      subtitle: s("string"),
      options: arr(obj({ name: s("string"), muscles: s("string"), equipment: s("string"), why: s("string") })),
    }),
  },
  {
    name: "workout_summary",
    description:
      "Summary of today's workout so far: sets, kg lifted, PRs hit, each lift compared with last time on the same program day, and whether it is saved. Pass the whole result to WorkoutSummary.",
    inputSchema: obj({}),
    outputSchema: obj({
      screenTitle: SCREEN_TITLE,
      found: s("boolean"),
      status: s("string", "open | saved | empty"),
      statusLabel: s("string"),
      title: s("string"),
      subtitle: s("string"),
      setsLabel: s("string"),
      volumeLabel: s("string"),
      minutesLabel: s("string"),
      compareLabel: s("string", "e.g. '+6% vs last Lower B'"),
      prCount: s("number"),
      prLabel: s("string"),
      stats: obj({ sets: STAT, volume: STAT, prs: STAT, minutes: STAT }),
      prs: arr(obj({ exercise: s("string"), topSet: s("string"), e1rm: s("number"), label: s("string") })),
      lifts: arr(obj({ name: s("string"), today: s("string"), last: s("string"), change: s("string") })),
    }),
  },
  {
    name: "session_detail",
    description: "One past workout with every lift and set. ago 0 (default) = the most recent workout, which is what 'last time' or 'my last workout' means; 1 = the one before that. Pass the whole result to SessionDetail.",
    inputSchema: obj({ ago: s("number", "0 = most recent workout (default)") }),
    outputSchema: obj({
      screenTitle: SCREEN_TITLE,
      found: s("boolean"),
      title: s("string", "program day"),
      subtitle: s("string", "date and how long ago"),
      setsLabel: s("string"),
      volumeLabel: s("string"),
      minutesLabel: s("string"),
      compareLabel: s("string"),
      stats: obj({ workout: STAT, sets: STAT, volume: STAT, minutes: STAT }),
      lifts: arr(obj({ name: s("string"), sets: s("string"), top: s("string") })),
    }),
  },
  {
    name: "form_guide",
    description:
      "Curated technique notes for a main lift: setup, steps and common mistakes, with the source. Pass the whole result to FormGuide. For lifts without notes, hasGuide is false and description holds the catalog how-to.",
    inputSchema: obj({ exercise: exerciseRef }, ["exercise"]),
    outputSchema: obj({
      screenTitle: SCREEN_TITLE,
      found: s("boolean"),
      hasGuide: s("boolean"),
      name: s("string"),
      muscles: s("string"),
      setup: s("string"),
      steps: arr(s("string")),
      mistakes: arr(s("string")),
      source: s("string"),
    }),
  },
  {
    name: "log_set",
    description:
      "MUTATION. Write one set to today's workout. Only ever called as Mutation(\"log_set\", {set: $set}); SetLogger fills $set when the lifter checks a set.",
    inputSchema: obj({ set: obj({ exercise: s("string"), index: s("number"), kg: s("number"), reps: s("number"), done: s("boolean") }) }, ["set"]),
    outputSchema: obj({ ok: s("boolean"), isPR: s("boolean"), message: s("string") }),
  },
  {
    name: "swap_exercise",
    description:
      "MUTATION. Replace an exercise in today's workout (only before any of its sets are logged). Only ever called as Mutation(\"swap_exercise\", {swap: $swap}); SwapList fills $swap = {from, to} when the lifter taps an option.",
    inputSchema: obj({ swap: obj({ from: exerciseRef, to: exerciseRef }) }, ["swap"]),
    outputSchema: obj({ ok: s("boolean"), from: s("string"), to: s("string"), message: s("string") }),
  },
  {
    name: "finish_workout",
    description: "MUTATION. Save today's workout and end the session (keeps only checked sets). Put it on the workout summary screen.",
    inputSchema: obj({}),
    outputSchema: obj({ ok: s("boolean"), message: s("string") }),
  },
  {
    name: "program_draft",
    description:
      "A training program YOU write, checked by the app: each lift is matched to the exercise catalog, rest and load steps are filled in, a lift that needs equipment the lifter lacks is swapped for one that fits, each day is cut to the minutes given (fitted lists what changed), and the taps the lifter made on the program screen (swap, remove, add, sets, reps) are applied. Pass the whole result to ProgramEditor. To change the program, rewrite this Query's days.",
    inputSchema: obj(
      {
        name: s("string", "short program name, e.g. 'Dumbbell 3-day'"),
        goal: s("string", "what the lifter asked for, in a few words"),
        equipment: s("string", "equipment the lifter has or rules out, in their words, e.g. 'dumbbells only', 'full gym, no barbell'"),
        minutes: s("number", "time per workout the lifter gave, if any; the app trims each day to it"),
        days: arr(obj({ name: s("string", "e.g. 'Push', 'Full body A'"), lifts: arr(s("string", "'Exercise Name SETSxREPS', e.g. 'Goblet Squat 3x10'")) })),
      },
      ["name", "days"],
    ),
    outputSchema: obj({
      screenTitle: SCREEN_TITLE,
      subtitle: s("string", "days a week, equipment, minutes per workout"),
      status: s("string", "draft | active"),
      statusLabel: s("string"),
      warnings: arr(s("string")),
      fitted: arr(s("string", "what the app swapped or trimmed to fit the equipment and minutes, one line per change, each starting with its day")),
      fitSummary: s("string", "the same changes counted in one line, e.g. 'Fitted to 45 min: 9 lifts left out, 2 lifts cut to 3 sets'"),
      days: arr(obj({ name: s("string"), weekday: s("string"), focus: s("string"), summary: s("string"), lifts: arr(obj({ name: s("string"), target: s("string") })) })),
    }),
  },
  {
    name: "edit_program",
    description: "MUTATION. One tap on the program screen. Only ever called as Mutation(\"edit_program\", {edit: $edit}); ProgramEditor fills $edit.",
    inputSchema: obj({ edit: obj({ op: s("string"), day: s("string"), exercise: s("string"), to: s("string"), n: s("number") }) }, ["edit"]),
    outputSchema: obj({ ok: s("boolean"), message: s("string") }),
  },
  {
    name: "save_program",
    description: "MUTATION. Make the program on screen the lifter's active program (it then drives today's workout, the overload rule and workout mode). Called as Mutation(\"save_program\", {}).",
    inputSchema: obj({}),
    outputSchema: obj({ ok: s("boolean"), message: s("string") }),
  },
  {
    name: "plan_adjustment",
    description:
      "A change to the workout in progress that YOU propose from the lifter's request; the app checks it against today's session and never touches logged sets. drop: lifts to skip. swap: [{from, to}] (leave out to and the app picks the closest alternative). sets: [{exercise, sets}] for fewer sets. avoid_equipment: e.g. 'bench' when it is taken (every lift not started that needs it is swapped). minutes: time left (lifts that don't fit are cut or dropped, in order). Pass the whole result to AdjustCard.",
    inputSchema: obj({
      request: s("string", "the lifter's words"),
      drop: arr(exerciseRef),
      swap: arr(obj({ from: exerciseRef, to: exerciseRef })),
      sets: arr(obj({ exercise: exerciseRef, sets: s("number") })),
      avoid_equipment: s("string"),
      minutes: s("number"),
      pain: s("string", "a sore body part when the lifter mentions pain (knee, shoulder, lower back, elbow, wrist, hip); the app leaves out every lift that loads it"),
    }),
    outputSchema: obj({
      screenTitle: SCREEN_TITLE,
      subtitle: s("string"),
      status: s("string", "proposed | applied | none"),
      changes: arr(obj({ kind: s("string"), label: s("string"), detail: s("string") })),
      keptLabel: s("string", "what stays: the logged sets"),
      afterLabel: s("string", "lifts, sets and minutes left after the change"),
      warnings: arr(s("string")),
    }),
  },
  {
    name: "apply_adjustment",
    description: "MUTATION. Apply the change the plan_adjustment Query on screen shows. Called as Mutation(\"apply_adjustment\", {}).",
    inputSchema: obj({}),
    outputSchema: obj({ ok: s("boolean"), message: s("string") }),
  },
  {
    name: "undo_adjustment",
    description: "MUTATION. Put today's workout back as it was before the change. Called as Mutation(\"undo_adjustment\", {}).",
    inputSchema: obj({}),
    outputSchema: obj({ ok: s("boolean"), message: s("string") }),
  },
  {
    name: "next_session_advice",
    description:
      "After a workout: for each lift of the last finished workout, the rule's call for next time (add weight when every set hit its reps, deload 10% after missing reps twice at the same weight, otherwise repeat), with the next weight and the reason. Pass the whole result to AdviceList.",
    inputSchema: obj({}),
    outputSchema: obj({
      screenTitle: SCREEN_TITLE,
      subtitle: s("string"),
      day: s("string"),
      lifts: arr(obj({ name: s("string"), action: s("string", "add | repeat | deload"), actionLabel: s("string"), today: s("string"), nextLabel: s("string"), reason: s("string") })),
      stats: obj({ add: STAT, repeat: STAT, deload: STAT }),
      applied: s("boolean"),
    }),
  },
  {
    name: "apply_advice",
    description: "MUTATION. Make the next_session_advice weights the starting weights of the lifter's next workout. Called as Mutation(\"apply_advice\", {}).",
    inputSchema: obj({}),
    outputSchema: obj({ ok: s("boolean"), message: s("string") }),
  },
];
