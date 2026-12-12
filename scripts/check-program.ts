// Self-check for fitting a program to the lifter's time and equipment: `node scripts/check-program.ts`
import assert from "node:assert/strict";
import { register } from "node:module";

register("./node-hooks.mjs", import.meta.url);
const { fitDay, equipmentLimits, newTally, fitSummary } = await import("../src/lib/tools.ts");
const { getExercise, resolveExercise } = await import("../src/lib/catalog.ts");
const { guardProgram, minutesIn, equipmentIn } = await import("../src/lib/program-text.ts");

// Equipment in the lifter's words.
assert.deepEqual(equipmentLimits("dumbbells only").allowed?.sort(), ["Bench", "Bodyweight", "Dumbbell"]);
assert.equal(equipmentLimits("full gym").allowed, null);
assert.deepEqual(equipmentLimits("full gym, no barbell"), { allowed: null, excluded: ["Barbell", "EZ bar", "Squat rack"] });
assert.ok(!equipmentLimits("dumbbells and a pull-up bar").allowed?.includes("Barbell"));
assert.ok(equipmentLimits("no equipment").allowed?.includes("Pull-up bar"));
assert.ok(!equipmentLimits("dumbbells, no bench").allowed?.includes("Bench"));

// A day the model wrote too long for 45 minutes with dumbbells only (the day 11 repro, plus a Cable Crunch).
const lift = (name: string, sets = 3, reps = 10) => {
  const e = resolveExercise(name);
  assert.ok(e, name);
  // Same rest rule as the app: 120 s for compounds at 8+ reps, 75 s for accessories.
  const compound = ["squat", "hinge", "lunge", "hip-thrust", "bench", "overhead-press", "row", "pull-up", "leg-press"].includes(e.sketch.split(":")[0]);
  return { exerciseId: e.id, sets, reps, restSec: compound ? 120 : 75, step: 2 };
};
const minutes = (d: { exercises: { sets: number; restSec: number }[] }) => Math.round(d.exercises.reduce((m, e) => m + e.sets * (e.restSec + 40), 0) / 60 / 5) * 5;
const dayA = {
  key: "a", name: "Day A", focus: "", weekday: 0,
  exercises: ["Dumbbell Bench Press", "One-Arm Dumbbell Row", "Dumbbell Shoulder Press", "Lateral Raise", "Hammer Curl", "Overhead Dumbbell Extension", "Goblet Squat", "Dumbbell Romanian Deadlift", "Cable Crunch", "Dumbbell Calf Raise"].map((n) => lift(n)),
};
assert.ok(minutes(dayA) > 60);
const tally = newTally();
const notes = fitDay(dayA, 45, equipmentLimits("dumbbells only"), tally);
assert.ok(minutes(dayA) <= 45, `still ${minutes(dayA)} min`);
assert.ok(dayA.exercises.every((e) => getExercise(e.exerciseId).equipment.every((x: string) => ["Dumbbell", "Bench", "Bodyweight"].includes(x))));
assert.ok(!dayA.exercises.some((e) => e.exerciseId === "cable-crunch"));
// The compounds stay; accessories go first, and the screen says what changed.
for (const n of ["Dumbbell Bench Press", "One-Arm Dumbbell Row", "Goblet Squat"]) assert.ok(dayA.exercises.some((e) => e.exerciseId === resolveExercise(n)!.id), n);
// Accessories go from the end: the calf raise and the curl are cut before the first accessory, the lateral raise.
assert.ok(!dayA.exercises.some((e) => e.exerciseId === resolveExercise("Hammer Curl")!.id));
assert.ok(dayA.exercises.some((e) => e.exerciseId === resolveExercise("Lateral Raise")!.id));
// The Cable Crunch was swapped for a core lift without a cable, then cut for time: it is named as written.
assert.match(notes.join("\n"), /left out .*Cable Crunch/);
assert.doesNotMatch(notes.join("\n"), /instead of Cable Crunch/);
assert.match(notes.join("\n"), /^Day A: left out Hammer Curl, .*Dumbbell Calf Raise, to fit 45 min$/m);
// The one-line summary counts the same changes the list names: every lift left out, none swapped that was cut.
const leftOut = notes.join("\n").match(/left out (.*), to fit/)![1].split(/, | and /);
assert.equal(tally.left, leftOut.length);
assert.equal(tally.swapped, 0);
assert.equal(fitSummary(tally, 45), `Fitted to 45 min: ${leftOut.length} lifts left out`);

// All compounds, 5 sets each: sets come off (not below 2), nothing is dropped.
const heavy = { key: "b", name: "Heavy", focus: "", weekday: 0, exercises: [lift("Back Squat", 5, 5), lift("Bench Press", 5, 5), lift("Barbell Row", 5, 5)].map((e) => ({ ...e, restSec: 180 })) };
const heavyTally = newTally();
const heavyNotes = fitDay(heavy, 45, equipmentLimits(""), heavyTally);
assert.equal(heavy.exercises.length, 3);
assert.ok(minutes(heavy) <= 45 && heavy.exercises.every((e) => e.sets >= 2));
assert.match(heavyNotes[0], /^Heavy: 4 sets instead of 5 on /);
assert.equal(heavyTally.cut, heavyNotes[0].match(/on (.*), to fit/)![1].split(/, | and /).length);
assert.match(fitSummary(heavyTally, 45), /^Fitted to 45 min: \d lifts? cut to 4 sets$/);
// No budget and a full gym: the day is left as the model wrote it.
const free = { key: "c", name: "Free", focus: "", weekday: 0, exercises: [lift("Cable Crunch"), lift("Barbell Row")] };
assert.deepEqual(fitDay(free, 0, equipmentLimits("")), []);
assert.equal(free.exercises.length, 2);
// "no barbell" in a full gym swaps the barbell lift for one that fits.
const noBar = { key: "d", name: "D", focus: "", weekday: 0, exercises: [lift("Back Squat", 3, 5)] };
const barTally = newTally();
assert.match(fitDay(noBar, 0, equipmentLimits("full gym, no barbell"), barTally)[0], /instead of Back Squat \(no barbell/);
assert.equal(fitSummary(barTally, 0), "Fitted to your equipment: 1 lift swapped");
assert.equal(fitSummary(newTally(), 45), "");
assert.ok(!getExercise(noBar.exercises[0].exerciseId).equipment.includes("Barbell"));

// "Legs" is a region: leg muscles, not every lift with "leg" in its name; a sore knee leaves out squats and lunges.
const { toolProvider } = await import("../src/lib/tools.ts");
for (const args of [{ pain: "knee", muscle: "legs" }, { pain: "knee", query: "legs" }]) {
  const found = (await toolProvider.search_exercises(args)) as { results: { muscles: string; pattern: string }[]; screenTitle: string };
  assert.ok(found.results.length > 0);
  assert.ok(found.results.every((r) => /Quads|Hamstrings|Glutes|Calves/.test(r.muscles) && !/squat|lunge/.test(r.pattern)), JSON.stringify(found.results));
  assert.equal(found.screenTitle, "Leg lifts that spare your knee");
}

// The lifter's words reach program_draft through the guard.
assert.equal(minutesIn("3 days a week, dumbbells only, 45 minutes"), 45);
assert.equal(minutesIn("a 45-min workout"), 45);
assert.equal(minutesIn("Fit each day in an hour"), 60);
assert.equal(minutesIn("3x10 bench"), 0);
assert.equal(equipmentIn("3 days a week, dumbbells only, 45 minutes"), "dumbbells only");
assert.equal(equipmentIn("Push: bench press 4x6, dumbbell fly 3x12"), "");
assert.equal(equipmentIn("full body, no barbell"), "no barbell");
const draft = 'root = Screen(d.screenTitle, d.subtitle, [e])\nd = Query("program_draft", {name: "DB 3-day", days: [{name: "A", lifts: ["Goblet Squat 3x10"]}]}, {days: []})\ne = ProgramEditor(d, $edit, doEdit, doSave)';
assert.match(guardProgram(draft, "3 days a week, dumbbells only, 45 minutes").program, /Query\("program_draft", \{equipment: "dumbbells only", minutes: 45, name: "DB 3-day"/);
assert.match(guardProgram(draft.replace("{name:", "{minutes: 60, equipment: \"dumbbells\", name:"), "dumbbells only, 45 minutes").program, /\{minutes: 45, equipment: "dumbbells", name:/);
// An edit that left the draft alone: the guard sends the draft with the new budget.
const edit = guardProgram('more = FollowUps(["Shorter"])', "Fit each day in 45 minutes", draft);
assert.match(edit.program, /^d = Query\("program_draft", \{minutes: 45, name:/m);
assert.equal(guardProgram('more = FollowUps(["x"])', "Swap squats", draft).program, 'more = FollowUps(["x"])');

console.log("program fit: ok");
