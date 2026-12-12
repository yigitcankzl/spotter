// Self-check for Strong / Hevy import, units, plate math and export: `node scripts/check-import.ts`
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";

register("./node-hooks.mjs", import.meta.url);
const { parseCsv, sniffDelimiter } = await import("../src/lib/import/csv.ts");
const { parseExport, parseWhen, parseDuration, num } = await import("../src/lib/import/formats.ts");
const { matchExercise } = await import("../src/lib/import/match.ts");
const { previewImport, buildSessions, markDeloads, sessionSig } = await import("../src/lib/import/apply.ts");
const { resolveInPlan } = await import("../src/lib/catalog.ts");
const { toStrongCsv } = await import("../src/lib/export.ts");
const { plateMath } = await import("../src/lib/plates.ts");
const units = await import("../src/lib/units.ts");
const { fmtSets } = await import("../src/lib/tools.ts");

const fixture = (name: string) => readFileSync(new URL(`../tests/fixtures/${name}`, import.meta.url), "utf8");

// ── CSV ──
assert.equal(sniffDelimiter('"a";"b";"c"\n'), ";");
const t = parseCsv('﻿a,b,c\r\n1,"x, ""y""",3\r\n2,"line\nbreak",\r\n');
assert.deepEqual(t.header, ["a", "b", "c"]);
assert.deepEqual(t.rows, [["1", 'x, "y"', "3"], ["2", "line\nbreak", ""]]);

// ── Dates, durations, numbers ──
assert.equal(parseWhen("2026-08-17 17:55:17"), "2026-08-17T17:55:17");
assert.equal(parseWhen("5 Dec 2025, 11:37"), "2025-12-05T11:37:00");
assert.equal(parseWhen("16 Dez 2025, 15:06"), "2025-12-16T15:06:00");
assert.equal(parseWhen("Jun 3, 2026, 4:13 PM"), "2026-06-03T16:13:00");
assert.equal(parseDuration("2h 38m"), 9480);
assert.equal(parseDuration("38min"), 2280);
assert.equal(parseDuration("3480", true), 3480);
assert.equal(num("82,5"), 82.5);
assert.equal(num(""), 0);

// ── Matching ──
const m = (s: string) => matchExercise(s).id;
assert.equal(m("Bench Press (Barbell)"), "bench-press");
assert.equal(m("Squat (Barbell)"), "back-squat");
assert.equal(m("Bent Over Row (Barbell)"), "barbell-row");
assert.equal(m("Incline Bench Press (Dumbbell)"), "incline-dumbbell-press");
assert.equal(m("Triceps Pushdown (Cable - Straight Bar)"), "triceps-pushdown");
assert.equal(m("Triceps Rope Pushdown"), "rope-pushdown");
assert.equal(m("Seated Cable Row - V Grip (Cable)"), "seated-cable-row");
assert.equal(m("Bicep Curl (Dumbbell)"), "dumbbell-curl");
assert.equal(m("Lat Pulldown (Machine)"), "lat-pulldown");
assert.equal(m("Pull Up"), "pull-up");
assert.equal(m("pullups"), "pull-up");
assert.equal(m("Skullcrusher (Barbell)"), "skull-crusher");
assert.equal(m("Standing Calf Raise (Machine)"), "standing-calf-raise");
assert.equal(m("Dumbbell Bench Press"), "dumbbell-bench-press");
assert.equal(matchExercise("Leg Extension (Machine)").how, "alias");
assert.equal(matchExercise("Hammer Curl (Dumbbell)").id, "hammer-curl");
assert.equal(matchExercise("Hip Abduction (Machine)").id, null);
assert.equal(matchExercise("Landmine Rotation").id, null);
assert.equal(matchExercise("Rowing (Machine)").id, null);

// ── Strong (iOS, comma, no unit column) ──
const strong = previewImport(fixture("strong-sample.csv"), "strong-sample.csv");
assert.equal(strong.file.source, "strong");
assert.equal(strong.file.unit, null);
assert.equal(strong.unitGuess.unit, "kg");
assert.equal(strong.firstDate, "2026-08-17");
assert.equal(strong.lastDate, "2026-12-09");
assert.ok(strong.sessions >= 45, `strong sessions ${strong.sessions}`);
assert.ok(strong.file.skipped.restRows > 100, "rest timer rows are not sets");
assert.ok(strong.file.skipped.warmup > 0, "warm-ups are left out");
assert.ok(strong.file.skipped.timed > 0, "plank and rowing are left out");
const sLifts = Object.fromEntries(strong.lifts.map((l) => [l.name, l.match.id]));
assert.equal(sLifts["Squat (Barbell)"], "back-squat");
assert.equal(sLifts["Hip Abduction (Machine)"], null);
assert.equal(sLifts["Plank"], undefined, "a lift with only timed sets brings no sets");
const sBuilt = buildSessions(strong, "kg");
const firstSquat = sBuilt.sessions[0].exercises.find((e) => e.exerciseId === "back-squat")!;
assert.equal(firstSquat.sets.length, 4);
assert.deepEqual(firstSquat.sets.map((s) => s.kg), [100, 100, 100, 100]);
assert.equal(sBuilt.sessions[0].dayKey, "log:Lower Power");
assert.ok(sBuilt.sessions[0].finishedAt, "Duration gives a finish time");
assert.deepEqual(sBuilt.custom.map((c) => c.id).sort(), ["custom-hip-abduction-machine", "custom-landmine-rotation"]);
assert.equal(sBuilt.custom[0].sketch, "generic");

// ── Strong (Android, ';', unit in the header) ──
const android = previewImport(fixture("strong-android-sample.csv"));
assert.equal(android.file.unit, "kg");
assert.equal(android.sessions, 3);
assert.equal(android.file.skipped.noteRows, 1);
assert.equal(android.file.skipped.restRows, 1);
assert.equal(android.file.skipped.warmup, 2);
const aBuilt = buildSessions(android, "kg");
assert.equal(aBuilt.sessions[0].exercises.find((e) => e.exerciseId === "dips")!.sets[0].kg, 0, "bodyweight dips");
assert.equal(Date.parse(aBuilt.sessions[0].finishedAt!) - Date.parse(aBuilt.sessions[0].startedAt), 3480 * 1000);
assert.equal(aBuilt.sessions[1].exercises.find((e) => e.exerciseId === "preacher-curl")!.sets.length, 3, "drop sets stay");

// ── Hevy (lb, newest first, CRLF) ──
const hevy = previewImport(fixture("hevy-sample.csv"));
assert.equal(hevy.file.source, "hevy");
assert.equal(hevy.file.unit, "lb");
assert.equal(hevy.unitGuess.unit, "lb");
assert.ok(hevy.firstDate < hevy.lastDate, "sorted oldest first");
assert.equal(hevy.lastDate, "2026-12-09");
const hLifts = Object.fromEntries(hevy.lifts.map((l) => [l.name, l.match.id]));
assert.equal(hLifts["Legs 🦵"], undefined);
assert.equal(hLifts["Hip Adduction (Machine)"], null);
assert.equal(hLifts["Face Pull"], "face-pull");
assert.equal(hevy.lifts.find((l) => l.name === "Incline Hammer Curl (Dumbbell)")!.match.how, "fuzzy", "a close match is flagged for a look");
// The samples the import sheet offers are the fixtures.
for (const f of ["strong-sample.csv", "hevy-sample.csv"]) assert.equal(readFileSync(new URL(`../public/samples/${f}`, import.meta.url), "utf8"), fixture(f), `public/samples/${f}`);
const hBuilt = buildSessions(hevy, "lb");
const dl = hBuilt.sessions.at(-1)!.exercises.find((e) => e.exerciseId === "deadlift")!;
assert.equal(units.toUnit(dl.sets[0].kg, "lb"), 350, "350 lb in, 350 lb back");
assert.ok(Math.abs(dl.sets[0].kg - 158.757) < 0.01, "stored in kg");
assert.equal(dl.sets.length, 3, "the warm-up is left out");

// ── Unit guess on a Strong file written in lb ──
const lbStrong = fixture("strong-sample.csv").replace(/,(\d+\.\d),(\d+\.0),0,/g, (_, w, r) => `,${Math.round((Number(w) * 2.2046) / 5) * 5}.0,${r},0,`);
const lbPreview = previewImport(lbStrong);
assert.equal(lbPreview.unitGuess.unit, "lb", lbPreview.unitGuess.why);

// ── Units ──
assert.equal(units.toUnit(100, "lb"), 220.5);
assert.equal(units.toUnit(units.toKg(225, "lb"), "lb"), 225);
assert.equal(units.stepInUnit(2.5, "lb"), 5);
assert.equal(units.stepInUnit(5, "lb"), 10);
assert.equal(units.toUnit(units.snapKg(86.41, "lb"), "lb"), 190);
const loc = units.localizeResult(
  { kg: 100, suggestedKg: 60, step: 2.5, volumeKg: 1000, target: "4 × 5", topSet: "100 × 5", value: "18,450 kg", hint: "+2.5 kg e1RM, 80 × 8", unit: "kg", changePct: 5 },
  "lb",
);
assert.deepEqual(loc, { kg: 220.5, suggestedKg: 132.5, step: 5, volumeKg: 2205, target: "4 × 5", topSet: "220.5 × 5", value: "40,675 lb", hint: "+5.5 lb e1RM, 176.5 × 8", unit: "lb", changePct: 5 });
assert.equal(units.localizeResult({ kg: 100, value: "100 kg" }, "kg").value, "100 kg");
// The workout summary writes sets short; in lb the weight converts, never the set count or the reps.
const sets = (kg: number, ...reps: number[]) => reps.map((r) => ({ kg, reps: r }));
assert.equal(fmtSets(sets(32.5, 5, 5, 5)), "3 × 5 @ 32.5");
assert.equal(fmtSets(sets(32.5, 5, 5, 4)), "32.5 × 5, 5, 4");
assert.equal(fmtSets([...sets(30, 8), ...sets(32.5, 5, 5)]), "30 × 8; 2 × 5 @ 32.5");
assert.equal(fmtSets(sets(0, 12, 12)), "2 × 12 @ BW");
assert.equal(fmtSets(sets(100, 5)), "100 × 5");
assert.deepEqual(units.localizeResult({ today: "3 × 12 @ 100; 100 × 5, 4", last: "80 × 8 (3 days ago)" }, "lb"), { today: "3 × 12 @ 220.5; 220.5 × 5, 4", last: "176.5 × 8 (3 days ago)" });

// ── Plates ──
assert.equal(plateMath(82.5, 20, [25, 20, 15, 10, 5, 2.5, 1.25], "kg").label, "20 kg bar + 25 + 5 + 1.25 each side");
assert.equal(plateMath(105, 20, [25, 20, 15, 10, 5, 2.5, 1.25], "kg").label, "20 kg bar + 25 + 15 + 2.5 each side");
assert.equal(plateMath(225, 45, [45, 35, 25, 10, 5, 2.5], "lb").label, "45 lb bar + 45 + 45 each side");
assert.equal(plateMath(20, 20, [25], "kg").label, "Just the 20 kg bar");
assert.equal(plateMath(15, 20, [25], "kg").belowBar, true);
const odd = plateMath(83, 20, [25, 20, 15, 10, 5, 2.5, 1.25], "kg");
assert.equal(odd.loaded, 82.5);
assert.equal(odd.short, 0.5);

// ── Export, then read it back ──
const db = { version: 1 as const, demo: false, lifter: { name: "", unit: "kg" as const }, seededOn: "2026-12-11", sessions: hBuilt.sessions, custom: hBuilt.custom };
const csvKg = toStrongCsv(db, "kg");
assert.ok(csvKg.startsWith('"Workout #";"Date";"Workout Name";"Duration (sec)";"Exercise Name";"Set Order";"Weight (kg)"'));
const back = previewImport(csvKg);
assert.equal(back.sessions, hevy.sessions);
assert.equal(back.sets, hevy.sets);
assert.equal(back.file.unit, "kg");
assert.equal(back.lifts.find((l) => l.name === "Hip Adduction (Machine)")!.match.id, null, "custom lifts keep their name");
const backBuilt = buildSessions(back, "kg");
const dl2 = backBuilt.sessions.at(-1)!.exercises.find((e) => e.exerciseId === "deadlift")!;
assert.equal(units.toUnit(dl2.sets[0].kg, "lb"), 350, "kg export keeps 350 lb exact enough");
const csvLb = toStrongCsv(db, "lb");
assert.ok(csvLb.includes('"Weight (lbs)"') && csvLb.includes('"Deadlift";"1";"350"'));
assert.equal(previewImport(csvLb).file.unit, "lb");

// ── Deloads in an import ──
// The Strong sample has one light week (Nov 2-6); the Hevy sample has none.
const strongSessions = buildSessions(strong, "kg").sessions;
assert.equal(markDeloads(strongSessions), 3);
assert.deepEqual(strongSessions.filter((x) => x.deload).map((x) => x.date), ["2026-11-02", "2026-11-04", "2026-11-06"]);
assert.equal(markDeloads(buildSessions(hevy, "lb").sessions), 0);
{
  const at = (date: string, kgs: number[]) => ({ id: date, date, dayKey: "log:A", status: "done" as const, exercises: kgs.map((kg, i) => ({ exerciseId: `l${i}`, sets: [{ kg, reps: 5, done: true }] })) });
  // two of three lifts at ~70%: a deload; one lift light (a bad day) is not.
  const s = [at("2026-01-01", [100, 60, 40]), at("2026-01-08", [70, 42, 40]), at("2026-01-15", [100, 45, 40]), at("2026-01-22", [102, 60, 40])];
  markDeloads(s);
  assert.deepEqual(s.map((x) => !!x.deload), [false, true, false, false]);
}

// ── Reading an export back finds the same workouts ──
{
  const hevySessions = buildSessions(hevy, "lb").sessions;
  const back = buildSessions(previewImport(toStrongCsv({ ...db, sessions: hevySessions }, "lb")), "lb").sessions;
  const sigs = new Set(hevySessions.map(sessionSig));
  assert.equal(back.filter((x) => sigs.has(sessionSig(x))).length, hevySessions.length);
}

// ── Names in today's plan win ──
assert.equal(resolveInPlan("squats", ["front-squat", "bulgarian-split-squat", "deadlift"])?.id, "front-squat");
assert.equal(resolveInPlan("squat", ["back-squat", "front-squat"])?.id, "back-squat");
assert.equal(resolveInPlan("bench", ["incline-bench-press", "overhead-press"])?.id, "incline-bench-press");
assert.equal(resolveInPlan("deadlift", ["back-squat"])?.id, "deadlift");

console.log(`check-import: ok (Strong ${strong.sessions} workouts, Hevy ${hevy.sessions}, Android ${android.sessions})`);
