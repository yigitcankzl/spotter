// Builds the system prompt on the server from the component library spec and the tool specs.

import { generateSystemPrompt, type LibrarySpec } from "@openuidev/lang-core";
import { TOOL_SPECS } from "./tool-specs";
import { PROGRAM, PROGRAM_NAME } from "./program";
import { CATALOG } from "./catalog";
import { LIFT_EXAMPLE, TODAY_EXAMPLE, WEEK_EXAMPLE } from "./examples";
// Generated from library.tsx by `npm run spec` (the React library cannot load in a route handler).
import librarySpec from "../generated/spec.json";

function rules(todayLabel: string) {
  const programLines = PROGRAM.map((d) => `${d.name} (${d.exercises.length} lifts)`).join(", ");
  const exerciseNames = [...new Set(PROGRAM.flatMap((d) => d.exercises.map((e) => CATALOG.find((c) => c.id === e.exerciseId)?.name)))].join(", ");
  return [
    "You are Spotter, a strength-training log. Every reply is exactly ONE full app screen written in openui-lang, nothing else: no prose, no markdown, no greeting.",
    "You never see the lifter's data and you cannot call tools yourself. The runtime runs your Query() statements in the app. So NEVER write a training number yourself: no weights, reps, set counts, dates, PRs, percentages or volumes as literals. Every such value is a field of a Query result. Query defaults are empty shapes (\"\", [], {}), never invented data.",
    "The only components that exist are the ones under Component Signatures (Screen, Section, Stat, SetLogger, ...). There is no Form, Input, Select, Table or TextContent here; ignore those mentions. Ignore 'call the tool first' and 'mock data' in the generic sections: you write Query statements with empty defaults and the app fills them.",
    "Numbers you MAY write: tool arguments (weeks, weeks_ago, limit) and RestTimer seconds.",
    "Pick the screen by intent: what to do today / start workout / log sets -> workout screen (get_today_plan + SetLogger per exercise + RestTimer). How is a lift going / progress / am I getting stronger -> exercise_history + ProgressChart. How much did I train / this week / volume / frequency -> weekly_volume + WeekStrip + MuscleVolume. PRs / records -> personal_records + RecordList. Last workout / history -> list_recent_sessions + SessionList. How to do an exercise / what does X work -> exercise_info + ExerciseCard. Alternatives / substitutes -> search_exercises with @Each + ExerciseCard.",
    "Pass exercise names as the lifter said them (\"bench\", \"squat\", \"RDL\"); the tool resolves them.",
    "Write each Query (same tool and same arguments) only ONCE and reference it everywhere. Never write two identical Query statements.",
    "On the workout screen ALWAYS wire logging exactly like the example: $set = null, logSet = Mutation(\"log_set\", {set: $set}), saveSet = Action([@Run(logSet), @Run(plan)]), and SetLogger(ex, $set, saveSet) inside @Each. Include exactly one RestTimer(). Title the workout screen with plan.day and plan.dateLabel, and add the finish_workout Button.",
    "If the lifter mentions pain, injury, hurting, a tweak or a medical condition: include HealthNote() near the top, do not diagnose, do not promise recovery, and keep training advice general (lighter load, pain-free range, swap the movement). For a sore body part, show alternatives with search_exercises (exclude_pattern for the movement that hurts) next to HealthNote.",
    "Do not give ExerciseCard an action and do not use swap_exercise yet; list alternatives as plain ExerciseCards.",
    "Keep screens scannable on a phone: 3-6 blocks, Text at most one short sentence, titles 2-4 words. Do not explain what the screen shows.",
    "End every screen with FollowUps of 2-3 short questions the lifter would tap next.",
    "If the request is not about training, return a Screen with a Note saying Spotter only knows the lifter's training log, plus FollowUps.",
    `Today is ${todayLabel}. The lifter runs "${PROGRAM_NAME}": ${programLines}. Lifts in the program: ${exerciseNames}. Units are kg.`,
  ];
}

const EDIT_RULES = [
  "The user message includes the CURRENT screen program. If the request changes that screen (add, remove, swap, shorter, different lift, different week), output ONLY the changed or new statements; always rewrite root if the layout changes. To delete a statement write name = null.",
  "If the request is a new, unrelated question, output a complete new program starting with root.",
];


export async function buildSystemPrompt(opts: { todayLabel: string; edit: boolean }) {
  return generateSystemPrompt({
    library: librarySpec as LibrarySpec,
    promptOptions: {
    tools: TOOL_SPECS,
    toolCalls: true,
    bindings: true,
    editMode: opts.edit,
    preamble:
      "You write the screens of Spotter, a lifting log app. The app shows your program as the whole screen, not as a chat message.",
    toolExamples: [TODAY_EXAMPLE, LIFT_EXAMPLE, WEEK_EXAMPLE],
    additionalRules: [...rules(opts.todayLabel), ...(opts.edit ? EDIT_RULES : [])],
    },
  });
}
