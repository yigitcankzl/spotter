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

const exerciseRef = s("string", "Exercise name as the lifter says it, e.g. 'bench', 'squat', 'Romanian Deadlift'");

export const TOOL_SPECS: ToolSpec[] = [
  {
    name: "get_today_plan",
    description:
      "Today's workout from the lifter's program, with suggested loads from progressive overload and last time's sets. Each item of exercises is passed whole to SetLogger.",
    inputSchema: obj({}),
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
          sets: arr(obj({ index: s("number"), prev: s("string"), kg: s("number"), reps: s("number"), done: s("boolean") })),
        }),
      ),
    }),
  },
  {
    name: "exercise_history",
    description:
      "One lift over time: top set and estimated 1RM (e1RM) per session, PR flags, trend. Pass the whole result to ProgressChart.",
    inputSchema: obj({ exercise: exerciseRef, weeks: s("number", "how far back, default 12") }, ["exercise"]),
    outputSchema: obj({
      found: s("boolean"),
      exercise: obj({ id: s("string"), name: s("string"), muscles: s("string") }),
      points: arr(obj({ label: s("string"), topSet: s("string"), e1rm: s("number"), isPR: s("boolean"), deload: s("boolean") })),
      best: obj({ e1rm: s("number"), e1rmLabel: s("string"), topSet: s("string"), label: s("string") }),
      latest: obj({ e1rm: s("number"), e1rmLabel: s("string"), topSet: s("string"), label: s("string"), sets: s("string") }),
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
      label: s("string"),
      range: s("string"),
      sessions: s("number"),
      plannedSessions: s("number"),
      sets: s("number"),
      volumeKg: s("number"),
      volumeLabel: s("string", "e.g. '18,450 kg'"),
      sessionsLabel: s("string", "e.g. '2 of 4'"),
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
      recentCount: s("number"),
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
      "Search the exercise catalog (wger). Filter by words, primary muscle (Chest, Lats, Traps, Shoulders, Biceps, Triceps, Quads, Hamstrings, Glutes, Calves, Abs, or 'back'), equipment, and exclude a movement pattern (squat, hinge, lunge, horizontal push, vertical push, ...).",
    inputSchema: obj({
      query: s("string"),
      muscle: s("string"),
      equipment: s("string"),
      exclude_pattern: s("string"),
      limit: s("number", "default 6"),
    }),
    outputSchema: obj({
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
    name: "log_set",
    description:
      "MUTATION. Write one set to today's workout. Only ever called as Mutation(\"log_set\", {set: $set}); SetLogger fills $set when the lifter checks a set.",
    inputSchema: obj({ set: obj({ exercise: s("string"), index: s("number"), kg: s("number"), reps: s("number"), done: s("boolean") }) }, ["set"]),
    outputSchema: obj({ ok: s("boolean"), isPR: s("boolean"), message: s("string") }),
  },
  {
    name: "swap_exercise",
    description: "MUTATION. Replace an exercise in today's workout with another one (only before any of its sets are logged).",
    inputSchema: obj({ from: exerciseRef, to: exerciseRef }, ["from", "to"]),
    outputSchema: obj({ ok: s("boolean"), message: s("string") }),
  },
  {
    name: "finish_workout",
    description: "MUTATION. Mark today's workout as finished and keep only the checked sets.",
    inputSchema: obj({}),
    outputSchema: obj({ ok: s("boolean"), message: s("string") }),
  },
];
