// Builds data/exercises.json: a trimmed snapshot of the wger exercise database
// (https://wger.de, CC-BY-SA 4.0). Run with `npm run catalog`.
//
// wger has ~1000 community exercises with uneven names and muscle tags. We keep a
// curated list of common gym lifts, give each a clean display name, and fix the
// muscle groups or equipment where wger's tags are wrong for how the lift is
// usually trained. Every entry keeps its wger id and author for attribution.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const API = "https://wger.de/api/v2/exerciseinfo/?limit=100&offset=";
const ENGLISH = 2;

// Muscle groups used everywhere in the app (weekly volume, swaps, filters).
const MUSCLE_GROUP = {
  1: "Biceps", 2: "Shoulders", 3: "Chest", 4: "Chest", 5: "Triceps", 6: "Abs",
  7: "Calves", 8: "Glutes", 9: "Traps", 10: "Quads", 11: "Hamstrings", 12: "Lats",
  13: "Biceps", 14: "Abs", 15: "Calves",
};

const EQUIPMENT = {
  "none (bodyweight exercise)": "Bodyweight", "SZ-Bar": "EZ bar", "Cable machine": "Cable",
  "Pull-up bar": "Pull-up bar", "Incline bench": "Bench", "Gym mat": null, "Swiss Ball": null,
};

// [display name, wger English name, overrides?]
// overrides: p = primary groups, s = secondary groups, e = equipment, pattern = movement
const PICKS = [
  // Chest
  ["Bench Press", "Bench Press", { p: ["Chest"], s: ["Triceps", "Shoulders"], e: ["Barbell", "Bench"], pattern: "horizontal push" }],
  ["Incline Bench Press", "Incline Bench Press - Barbell", { p: ["Chest"], s: ["Shoulders", "Triceps"], pattern: "horizontal push" }],
  ["Dumbbell Bench Press", "Benchpress Dumbbells", { p: ["Chest"], s: ["Triceps", "Shoulders"], pattern: "horizontal push" }],
  ["Incline Dumbbell Press", "Incline Bench Press - Dumbbell", { p: ["Chest"], s: ["Shoulders", "Triceps"], pattern: "horizontal push" }],
  ["Decline Bench Press", "Decline Bench Press Barbell", { p: ["Chest"], s: ["Triceps"], pattern: "horizontal push" }],
  ["Close-Grip Bench Press", "Bench Press Narrow Grip", { p: ["Triceps", "Chest"], s: ["Shoulders"], pattern: "horizontal push" }],
  ["Dumbbell Floor Press", "Dumbbell Floor Press", { p: ["Chest"], s: ["Triceps"], pattern: "horizontal push" }],
  ["Larsen Press", "Larsen Press", { p: ["Chest"], s: ["Triceps"], e: ["Barbell", "Bench"], pattern: "horizontal push" }],
  ["Machine Chest Press", "Chest Press", { p: ["Chest"], s: ["Triceps"], e: ["Machine"], pattern: "horizontal push" }],
  ["Smith Incline Press", "Smith Machine Slight Incline Press", { p: ["Chest"], s: ["Shoulders"], e: ["Smith machine"], pattern: "horizontal push" }],
  ["Dumbbell Fly", "Fly With Dumbbells", { p: ["Chest"], e: ["Dumbbell", "Bench"], pattern: "chest fly" }],
  ["Incline Dumbbell Fly", "Incline Dumbbell Fly", { p: ["Chest"], pattern: "chest fly" }],
  ["Cable Fly", "Fly With Cable", { p: ["Chest"], pattern: "chest fly" }],
  ["Low-to-High Cable Fly", "Cable Fly Upper Chest", { p: ["Chest"], pattern: "chest fly" }],
  ["Pec Deck", "Butterfly", { p: ["Chest"], e: ["Machine"], pattern: "chest fly" }],
  ["Push-Up", "Push-Up", { p: ["Chest"], s: ["Triceps", "Shoulders"], pattern: "horizontal push" }],
  ["Weighted Push-Up", "Weighted push-ups", { p: ["Chest"], s: ["Triceps"], pattern: "horizontal push" }],
  ["Dips", "Dips", { p: ["Chest", "Triceps"], s: ["Shoulders"], e: ["Dip bars"], pattern: "vertical push" }],
  // Back
  ["Deadlift", "Deadlifts", { p: ["Hamstrings", "Glutes"], s: ["Lats", "Traps", "Quads"], pattern: "hinge" }],
  ["Rack Pull", "Rack Deadlift", { p: ["Glutes", "Traps"], s: ["Hamstrings", "Lats"], e: ["Barbell"], pattern: "hinge" }],
  ["Sumo Deadlift", "Sumo Deadlift", { p: ["Glutes", "Quads"], s: ["Hamstrings"], e: ["Barbell"], pattern: "hinge" }],
  ["Barbell Row", "Barbell Row (Overhand)", { p: ["Lats"], s: ["Traps", "Biceps"], pattern: "horizontal pull" }],
  ["Underhand Barbell Row", "Barbell Row (Underhand)", { p: ["Lats"], s: ["Biceps"], pattern: "horizontal pull" }],
  ["Pendlay Row", "Pendelay Rows", { p: ["Lats"], s: ["Traps"], pattern: "horizontal pull" }],
  ["One-Arm Dumbbell Row", "Bent Over Dumbbell Rows (Single Arm)", { p: ["Lats"], s: ["Biceps"], pattern: "horizontal pull" }],
  ["Chest-Supported Dumbbell Row", "Incline Chest-Supported Dumbbell Row", { p: ["Lats"], s: ["Traps", "Biceps"], pattern: "horizontal pull" }],
  ["Meadows Row", "Meadows Row", { p: ["Lats"], s: ["Traps"], pattern: "horizontal pull" }],
  ["Kroc Row", "Kroc Row", { p: ["Lats"], s: ["Biceps"], e: ["Dumbbell"], pattern: "horizontal pull" }],
  ["T-Bar Row", "T-Bar row", { p: ["Lats"], s: ["Traps"], pattern: "horizontal pull" }],
  ["Seated Cable Row", "Seated Cable Row", { p: ["Lats"], s: ["Biceps", "Traps"], pattern: "horizontal pull" }],
  ["Machine Row", "Seated Row (Machine)", { p: ["Lats"], s: ["Biceps"], e: ["Machine"], pattern: "horizontal pull" }],
  ["Inverted Row", "Inverted Rows", { p: ["Lats"], s: ["Biceps"], pattern: "horizontal pull" }],
  ["Lat Pulldown", "Lat Pull Down (Straight Back)", { p: ["Lats"], s: ["Biceps"], e: ["Cable"], pattern: "vertical pull" }],
  ["Close-Grip Lat Pulldown", "Close-grip Lat Pull Down", { p: ["Lats"], s: ["Biceps"], e: ["Cable"], pattern: "vertical pull" }],
  ["Neutral-Grip Lat Pulldown", "Neutral Grip Lat Pulldown", { p: ["Lats"], s: ["Biceps"], pattern: "vertical pull" }],
  ["Single-Arm Lat Pulldown", "Single-Arm Lat Pulldown", { p: ["Lats"], s: ["Biceps"], pattern: "vertical pull" }],
  ["Pull-Up", "Pull-ups", { p: ["Lats"], s: ["Biceps"], pattern: "vertical pull" }],
  ["Chin-Up", "Chin Up", { p: ["Lats", "Biceps"], pattern: "vertical pull" }],
  ["Assisted Pull-Up", "Assisted Pull-Up", { p: ["Lats"], s: ["Biceps"], pattern: "vertical pull" }],
  ["Straight-Arm Pulldown", "High-pulley pullover", { p: ["Lats"], pattern: "vertical pull" }],
  ["Dumbbell Pullover", "Pullover", { p: ["Lats", "Chest"], pattern: "vertical pull" }],
  ["Back Extension", "Hyperextensions", { p: ["Glutes", "Hamstrings"], e: ["Back extension bench"], pattern: "hinge" }],
  ["Barbell Shrug", "Shrugs, Barbells", { p: ["Traps"], pattern: "shrug" }],
  ["Dumbbell Shrug", "Shrugs, Dumbbells", { p: ["Traps"], pattern: "shrug" }],
  // Shoulders
  ["Overhead Press", "Overhead Barbell Press", { p: ["Shoulders"], s: ["Triceps"], pattern: "vertical push" }],
  ["Dumbbell Shoulder Press", "Shoulder Press, Dumbbells", { p: ["Shoulders"], s: ["Triceps"], pattern: "vertical push" }],
  ["Seated Barbell Press", "Shoulder Press, Barbell", { p: ["Shoulders"], s: ["Triceps"], pattern: "vertical push" }],
  ["Machine Shoulder Press", "Shoulder Press, on Machine", { p: ["Shoulders"], s: ["Triceps"], e: ["Machine"], pattern: "vertical push" }],
  ["Arnold Press", "Arnold Shoulder Press", { p: ["Shoulders"], s: ["Triceps"], pattern: "vertical push" }],
  ["Push Press", "Push Press", { p: ["Shoulders"], s: ["Triceps", "Quads"], e: ["Barbell"], pattern: "vertical push" }],
  ["Landmine Press", "Landmine press", { p: ["Shoulders"], s: ["Chest", "Triceps"], pattern: "vertical push" }],
  ["Lateral Raise", "Lateral Raises", { p: ["Shoulders"], pattern: "raise" }],
  ["Cable Lateral Raise", "Cable Lateral Raises (Single Arm)", { p: ["Shoulders"], pattern: "raise" }],
  ["Machine Lateral Raise", "Machine Side Lateral Raises", { p: ["Shoulders"], e: ["Machine"], pattern: "raise" }],
  ["Front Raise", "Front Raises", { p: ["Shoulders"], pattern: "raise" }],
  ["Rear Delt Fly", "Chest-Supported Rear Delt Raise", { p: ["Shoulders"], s: ["Traps"], pattern: "raise" }],
  ["Cable Rear Delt Fly", "Cable Rear Delt Fly", { p: ["Shoulders"], s: ["Traps"], pattern: "raise" }],
  ["Face Pull", "Facepull", { p: ["Shoulders"], s: ["Traps"], pattern: "horizontal pull" }],
  ["Upright Row", "Upright Row, SZ-bar", { p: ["Shoulders", "Traps"], pattern: "vertical pull" }],
  // Arms
  ["Barbell Curl", "Biceps Curls With Barbell", { p: ["Biceps"], pattern: "curl" }],
  ["EZ-Bar Curl", "Biceps Curls With SZ-bar", { p: ["Biceps"], pattern: "curl" }],
  ["Dumbbell Curl", "Biceps Curls With Dumbbell", { p: ["Biceps"], pattern: "curl" }],
  ["Hammer Curl", "Hammer Curls", { p: ["Biceps"], pattern: "curl" }],
  ["Incline Dumbbell Curl", "Dumbbell Incline Curl", { p: ["Biceps"], pattern: "curl" }],
  ["Preacher Curl", "Preacher Curls", { p: ["Biceps"], pattern: "curl" }],
  ["Cable Curl", "Cable Curls", { p: ["Biceps"], pattern: "curl" }],
  ["Bayesian Curl", "Bayesian Curl", { p: ["Biceps"], pattern: "curl" }],
  ["Concentration Curl", "Dumbbell Concentration Curl", { p: ["Biceps"], pattern: "curl" }],
  ["Spider Curl", "Spider Curl", { p: ["Biceps"], e: ["Dumbbell", "Bench"], pattern: "curl" }],
  ["Reverse Curl", "Reverse Curl", { p: ["Biceps"], pattern: "curl" }],
  ["Zottman Curl", "Zottman curl", { p: ["Biceps"], pattern: "curl" }],
  ["Triceps Pushdown", "Triceps Pushdown", { p: ["Triceps"], pattern: "triceps extension" }],
  ["Rope Pushdown", "Tricep Rope Pushdowns", { p: ["Triceps"], pattern: "triceps extension" }],
  ["Overhead Cable Extension", "Overhead Cable Tricep Extension", { p: ["Triceps"], pattern: "triceps extension" }],
  ["Overhead Dumbbell Extension", "Triceps Overhead (Dumbbell)", { p: ["Triceps"], pattern: "triceps extension" }],
  ["Skull Crusher", "Skullcrusher SZ-bar", { p: ["Triceps"], pattern: "triceps extension" }],
  ["Dumbbell Skull Crusher", "Skullcrusher Dumbbells", { p: ["Triceps"], pattern: "triceps extension" }],
  ["JM Press", "JM Press", { p: ["Triceps"], e: ["Barbell", "Bench"], pattern: "triceps extension" }],
  ["Triceps Kickback", "Tricep Dumbbell Kickback", { p: ["Triceps"], pattern: "triceps extension" }],
  ["Bench Dips", "Dips Between Two Benches", { p: ["Triceps"], pattern: "vertical push" }],
  ["Machine Triceps Extension", "Triceps on Machine", { p: ["Triceps"], e: ["Machine"], pattern: "triceps extension" }],
  // Legs
  ["Back Squat", "Squats", { p: ["Quads", "Glutes"], s: ["Hamstrings"], e: ["Barbell", "Squat rack"], pattern: "squat" }],
  ["Front Squat", "Front Squats", { p: ["Quads"], s: ["Glutes", "Abs"], e: ["Barbell", "Squat rack"], pattern: "squat" }],
  ["Paused Squat", "Paused Squats", { p: ["Quads", "Glutes"], pattern: "squat" }],
  ["Box Squat", "Low Box Squat - Wide Stance", { p: ["Quads", "Glutes"], s: ["Hamstrings"], pattern: "squat" }],
  ["Goblet Squat", "Dumbbell Goblet Squat", { p: ["Quads", "Glutes"], pattern: "squat" }],
  ["Hack Squat", "Hack Squats", { p: ["Quads"], s: ["Glutes"], e: ["Machine"], pattern: "squat" }],
  ["Smith Machine Squat", "Smith machine squat", { p: ["Quads", "Glutes"], e: ["Smith machine"], pattern: "squat" }],
  ["Belt Squat", "Belt Squat", { p: ["Quads", "Glutes"], e: ["Machine"], pattern: "squat" }],
  ["Leg Press", "Leg Press", { p: ["Quads", "Glutes"], e: ["Machine"], pattern: "squat" }],
  ["Single-Leg Press", "Single leg press", { p: ["Quads", "Glutes"], e: ["Machine"], pattern: "squat" }],
  ["Bulgarian Split Squat", "Bulgarian Squat with Dumbbells", { p: ["Quads", "Glutes"], pattern: "lunge" }],
  ["Dumbbell Split Squat", "Dumbbell Split Squat", { p: ["Quads", "Glutes"], pattern: "lunge" }],
  ["Walking Lunge", "Dumbbell Lunges Walking", { p: ["Quads", "Glutes"], pattern: "lunge" }],
  ["Barbell Lunge", "Barbell Lunges Standing", { p: ["Quads", "Glutes"], pattern: "lunge" }],
  ["Reverse Lunge", "Dumbbell Rear Lunge", { p: ["Quads", "Glutes"], pattern: "lunge" }],
  ["Step-Up", "Step-ups", { p: ["Quads", "Glutes"], pattern: "lunge" }],
  ["Leg Extension", "Leg Extension", { p: ["Quads"], e: ["Machine"], pattern: "knee extension" }],
  ["Romanian Deadlift", "Barbell Romanian Deadlift (RDL)", { p: ["Hamstrings", "Glutes"], pattern: "hinge" }],
  ["Dumbbell Romanian Deadlift", "Dumbbell Romanian Deadlift", { p: ["Hamstrings", "Glutes"], pattern: "hinge" }],
  ["Stiff-Leg Deadlift", "Stiff-legged Deadlifts", { p: ["Hamstrings"], s: ["Glutes"], pattern: "hinge" }],
  ["Single-Leg RDL", "Single-Leg Deadlift with Dumbbell", { p: ["Hamstrings", "Glutes"], pattern: "hinge" }],
  ["Good Morning", "Good Morning", { p: ["Hamstrings"], s: ["Glutes"], e: ["Barbell"], pattern: "hinge" }],
  ["Lying Leg Curl", "Leg Curls (laying)", { p: ["Hamstrings"], e: ["Machine"], pattern: "knee flexion" }],
  ["Seated Leg Curl", "Leg Curls (sitting)", { p: ["Hamstrings"], e: ["Machine"], pattern: "knee flexion" }],
  ["Nordic Curl", "Nordic Curl", { p: ["Hamstrings"], e: ["Bodyweight"], pattern: "knee flexion" }],
  ["Glute-Ham Raise", "Glute-Ham Raise", { p: ["Hamstrings", "Glutes"], pattern: "knee flexion" }],
  ["Hip Thrust", "Hip Thrust", { p: ["Glutes"], s: ["Hamstrings"], pattern: "hip extension" }],
  ["Dumbbell Hip Thrust", "Dumbbell Hip Thrust", { p: ["Glutes"], e: ["Dumbbell", "Bench"], pattern: "hip extension" }],
  ["Glute Bridge", "Glute Bridge", { p: ["Glutes"], e: ["Bodyweight"], pattern: "hip extension" }],
  ["Cable Glute Kickback", "Glute Kickback (Machine)", { p: ["Glutes"], e: ["Machine"], pattern: "hip extension" }],
  ["Standing Calf Raise", "Standing Calf Raises", { p: ["Calves"], e: ["Machine"], pattern: "calf raise" }],
  ["Seated Calf Raise", "Sitting Calf Raises", { p: ["Calves"], e: ["Machine"], pattern: "calf raise" }],
  ["Leg Press Calf Raise", "Calf Press Using Leg Press Machine", { p: ["Calves"], e: ["Machine"], pattern: "calf raise" }],
  ["Dumbbell Calf Raise", "Dumbbell Calf Raise", { p: ["Calves"], pattern: "calf raise" }],
  // Core
  ["Plank", "Plank", { p: ["Abs"], pattern: "core" }],
  ["Side Plank", "Side Plank", { p: ["Abs"], pattern: "core" }],
  ["Hanging Leg Raise", "Hanging Leg Raises", { p: ["Abs"], pattern: "core" }],
  ["Hanging Knee Raise", "Knee Raises", { p: ["Abs"], pattern: "core" }],
  ["Lying Leg Raise", "Leg Raises, Lying", { p: ["Abs"], e: ["Bodyweight"], pattern: "core" }],
  ["Cable Crunch", "Crunches With Cable", { p: ["Abs"], pattern: "core" }],
  ["Crunch", "Crunches", { p: ["Abs"], e: ["Bodyweight"], pattern: "core" }],
  ["Ab Wheel Rollout", "Ab wheel", { p: ["Abs"], e: ["Ab wheel"], pattern: "core" }],
  ["Pallof Press", "Pallof Press", { p: ["Abs"], pattern: "core" }],
  ["Cable Woodchopper", "Cable Woodchoppers", { p: ["Abs"], pattern: "core" }],
  ["Russian Twist", "Russian Twist", { p: ["Abs"], e: ["Dumbbell"], pattern: "core" }],
  ["Suitcase Carry", "Suitcase Carry", { p: ["Abs"], s: ["Traps"], pattern: "carry" }],
  ["Farmer's Carry", "Dumbbell farmer's carry", { p: ["Traps"], s: ["Abs"], pattern: "carry" }],
];

// Movement sketches (src/lib/movements.ts) are mapped by hand in data/exercises.json; keep them across
// rebuilds. New lifts start as "generic" until mapped (scripts/check-text.ts checks every entry).
const OUT = new URL("../data/exercises.json", import.meta.url);
const SKETCH = new Map(existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")).exercises.map((e) => [e.id, e.sketch]) : []);

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

function plain(html) {
  return (html || "")
    .replace(/<li>/g, " - ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchAll() {
  const out = [];
  for (let offset = 0; ; offset += 100) {
    const res = await fetch(API + offset, { headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(`wger ${res.status} at offset ${offset}`);
    const page = await res.json();
    out.push(...page.results);
    if (!page.next) break;
  }
  return out;
}

const all = await fetchAll();
const byName = new Map();
for (const ex of all) {
  const en = ex.translations.find((t) => t.language === ENGLISH);
  if (en && !byName.has(en.name.trim())) byName.set(en.name.trim(), { ex, en });
}

const missing = [];
const exercises = [];
for (const [name, wgerName, o = {}] of PICKS) {
  const hit = byName.get(wgerName);
  if (!hit) {
    missing.push(wgerName);
    continue;
  }
  const { ex, en } = hit;
  const groups = (list) => [...new Set(list.map((m) => MUSCLE_GROUP[m.id]).filter(Boolean))];
  const primary = o.p ?? groups(ex.muscles);
  const secondary = (o.s ?? groups(ex.muscles_secondary)).filter((g) => !primary.includes(g));
  const equipment =
    o.e ??
    [...new Set(ex.equipment.map((e) => (e.name in EQUIPMENT ? EQUIPMENT[e.name] : e.name)).filter(Boolean))];
  const description = plain(en.description);
  exercises.push({
    id: slug(name),
    name,
    pattern: o.pattern ?? null,
    sketch: SKETCH.get(slug(name)) ?? "generic",
    primary,
    secondary,
    equipment: equipment.length ? equipment : ["Bodyweight"],
    category: ex.category.name,
    description: description.length > 600 ? description.slice(0, 597).replace(/\s\S*$/, "") + "…" : description,
    wger: { id: ex.id, name: en.name, author: ex.license_author || null },
  });
}

if (missing.length) console.warn("Not found in wger:", missing.join(", "));
mkdirSync(new URL("../data/", import.meta.url), { recursive: true });
writeFileSync(
  OUT,
  JSON.stringify(
    {
      source: "wger exercise database, https://wger.de/api/v2/exerciseinfo/",
      license: "CC-BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/",
      note: "Trimmed snapshot. Display names, muscle groups and equipment were edited by hand for some entries.",
      fetched: new Date().toISOString().slice(0, 10),
      count: exercises.length,
      exercises,
    },
    null,
    1,
  ) + "\n",
);
console.log(`Wrote ${exercises.length} exercises (${missing.length} missing).`);
