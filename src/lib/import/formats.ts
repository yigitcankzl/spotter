// Strong and Hevy CSV exports -> plain workouts. Columns are found by header name, never position.
//
// Formats, checked against real export files committed to public repos and open-source importers:
//
// Strong (no official column spec; the CSV can't be re-imported into Strong itself,
// https://help.strongapp.io/article/235-export-workout-data):
//  A. iOS, comma:  Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE
//     Date "2020-12-30 18:51:52" (local), Duration "2h 38m" / "38min" / "5m". Weight has NO unit column:
//     it is in whatever unit the app was set to, so we guess and let the lifter correct it.
//     e.g. github.com/AlexandrosKyriakakis/StrongAppAnalytics (Data/strong.csv),
//     github.com/shreybirmiwal/strong-stats (strong.csv, 2025, "Rest Timer" rows, float reps),
//     github.com/harrig12/strong; 2019 files lack Duration (github.com/mtanzim/vis-strong-go fixtures/alt.csv).
//  B. Android, ';' and every field quoted:
//     "Workout #";"Date";"Workout Name";"Duration (sec)";"Exercise Name";"Set Order";"Weight (kg)";"Reps";"RPE";"Distance (meters)";"Seconds";"Notes";"Workout Notes"
//     The unit is in the header. e.g. github.com/AbishakeSrithar/fitness-tracker-backend (strongData.csv),
//     github.com/matias-ceau/biovector (W/D/F set orders).
//  C. Older Android (2018), ';' with per-row unit columns:
//     Date;Workout Name;Exercise Name;Set Order;Weight;Weight Unit;Reps;RPE;Distance;Distance Unit;Seconds;Notes;Workout Notes;Workout Duration
//     e.g. github.com/sitek94/strong-charts (static/example-dataset.csv).
//  Set Order: 1..N per exercise, "W" warm-up, "D" drop set, "F" failure; "Rest Timer" and "Note" rows are not sets.
//  Importers that handle the same cases: github.com/IgnisDa/ryot (crates/services/importer/strong-app),
//  github.com/bandinopla/weightxreps-client (import-from-strongapp.js).
//
// Hevy (workout_data.csv), every name quoted:
//   "title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"
//   weight_kg OR weight_lbs and distance_km OR distance_miles, following the lifter's settings.
//   Dates "5 Dec 2025, 11:37" (month names follow the app language; "Dez" seen), newest workout first,
//   set_index from 0, set_type normal | warmup | dropset | failure.
//   e.g. github.com/TonyTromp/HevyConnect (workouts.csv, kg), github.com/inkandswitch/patchwork-experiments
//   (strength/workout_data.csv, weight_lbs, CRLF), github.com/sheehanr/fitness-data-visualizer (weight_lbs),
//   github.com/IgnisDa/ryot (crates/services/importer/hevy), github.com/ErikBjare/quantifiedme (hevy.py, "%d %b %Y, %H:%M").

import type { Unit } from "../units";
import { parseCsv } from "./csv";

export type Source = "strong" | "hevy";
export type SetKind = "normal" | "warmup" | "drop" | "failure";

export interface ImportSet {
  /** in the file's unit; 0 for bodyweight */
  weight: number;
  reps: number;
  kind: SetKind;
  rpe?: number;
  /** the row's own unit (Strong format C), when the file says it per row */
  unit?: Unit;
}
export interface ImportExercise {
  name: string;
  sets: ImportSet[];
}
export interface ImportWorkout {
  title: string;
  /** local "YYYY-MM-DDTHH:MM:SS" */
  start: string;
  end?: string;
  exercises: ImportExercise[];
}
export interface ParsedFile {
  source: Source;
  format: string;
  /** unit named by the file (header or rows); null when the file doesn't say (Strong iOS) */
  unit: Unit | null;
  workouts: ImportWorkout[];
  skipped: { warmup: number; timed: number; restRows: number; noteRows: number; badRows: number };
}

const MONTHS: Record<string, number> = {};
[
  ["jan", "january", "janv", "jän", "jaen", "ene", "gen", "sty"],
  ["feb", "february", "febr", "fév", "fev", "lut"],
  ["mar", "march", "mär", "maerz", "märz", "mars", "marzo"],
  ["apr", "april", "avr", "abr", "kwi"],
  ["may", "mai", "mag", "mayo", "maj"],
  ["jun", "june", "juni", "juin", "giu", "cze"],
  ["jul", "july", "juli", "juil", "lug", "lip"],
  ["aug", "august", "août", "aout", "ago", "sie"],
  ["sep", "sept", "september", "set", "wrz"],
  ["oct", "october", "okt", "oktober", "ott", "out", "paź"],
  ["nov", "november", "noviembre", "lis"],
  ["dec", "december", "dez", "dezember", "déc", "dic", "dis", "gru"],
].forEach((names, i) => names.forEach((n) => (MONTHS[n] = i + 1)));

const p2 = (n: number) => String(n).padStart(2, "0");
const local = (y: number, mo: number, d: number, h = 0, mi = 0, s = 0) => `${y}-${p2(mo)}-${p2(d)}T${p2(h)}:${p2(mi)}:${p2(s)}`;

/** Every date shape the two apps write, to a local ISO string (no time zone). */
export function parseWhen(raw: string): string | null {
  const s = raw.trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return local(+m[1], +m[2], +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
  // Hevy: "5 Dec 2025, 11:37" (and other languages: "16 Dez 2025, 15:06")
  m = s.match(/^(\d{1,2})\.?\s+([^\s\d,.]+)\.?\s+(\d{4}),?\s+(\d{1,2}):(\d{2})(?:\s*([AaPp])\.?[Mm]\.?)?/);
  if (m && MONTHS[m[2].toLowerCase()]) return local(+m[3], MONTHS[m[2].toLowerCase()], +m[1], h12(+m[4], m[6]), +m[5]);
  // A US-locale spreadsheet re-save: "Jun 3, 2026, 4:13 PM"
  m = s.match(/^([^\s\d,.]+)\.?\s+(\d{1,2}),?\s+(\d{4}),?\s+(\d{1,2}):(\d{2})(?:\s*([AaPp])\.?[Mm]\.?)?/);
  if (m && MONTHS[m[1].toLowerCase()]) return local(+m[3], MONTHS[m[1].toLowerCase()], +m[2], h12(+m[4], m[6]), +m[5]);
  return null;
}
function h12(h: number, ap?: string) {
  if (!ap) return h;
  const pm = ap.toLowerCase() === "p";
  return (h % 12) + (pm ? 12 : 0);
}

/** "2h 38m", "38min", "5m", "1h", "3600" (seconds) -> seconds */
export function parseDuration(raw: string, plainIsSeconds = false): number | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) return plainIsSeconds ? Number(s) : Number(s) * 60;
  const h = s.match(/(\d+)\s*h/);
  const m = s.match(/(\d+)\s*m(?:in)?/);
  const sec = s.match(/(\d+)\s*s/);
  if (!h && !m && !sec) return null;
  return (h ? +h[1] * 3600 : 0) + (m ? +m[1] * 60 : 0) + (sec ? +sec[1] : 0);
}

/** "82.5", "82,5" (decimal comma), "" -> number (NaN for junk) */
export function num(raw: string | undefined): number {
  const s = (raw ?? "").trim();
  if (!s) return 0;
  return Number(s.replace(/\s/g, "").replace(/,(\d+)$/, ".$1"));
}

const unitFrom = (s: string): Unit | null => (/\blbs?\b|pound/i.test(s) ? "lb" : /\bkgs?\b|kilo/i.test(s) ? "kg" : null);

export function detectSource(header: string[]): Source | null {
  const h = header.map((x) => x.toLowerCase());
  if (h.includes("exercise_title") && h.includes("start_time")) return "hevy";
  if (h.includes("exercise name") && h.includes("set order")) return "strong";
  return null;
}

function addTime(isoLocal: string, seconds: number) {
  const [d, t] = isoLocal.split("T");
  const [y, mo, da] = d.split("-").map(Number);
  const [h, mi, s] = t.split(":").map(Number);
  const dt = new Date(y, mo - 1, da, h, mi, s + seconds);
  return local(dt.getFullYear(), dt.getMonth() + 1, dt.getDate(), dt.getHours(), dt.getMinutes(), dt.getSeconds());
}

function pushSet(w: ImportWorkout, exName: string, set: ImportSet) {
  // One exercise entry per lift per workout, even if the lifter came back to it later.
  let ex = w.exercises.find((e) => e.name === exName);
  if (!ex) {
    ex = { name: exName, sets: [] };
    w.exercises.push(ex);
  }
  ex.sets.push(set);
}

export function parseExport(text: string): ParsedFile {
  const table = parseCsv(text);
  const source = detectSource(table.header);
  if (!source) throw new Error("This doesn’t look like a Strong or Hevy export. Export a CSV from the app’s settings and try again.");
  const col = (...names: string[]) => {
    const lower = table.header.map((h) => h.toLowerCase());
    for (const n of names) {
      const i = lower.indexOf(n.toLowerCase());
      if (i >= 0) return i;
    }
    return -1;
  };
  const prefixCol = (prefix: string) => table.header.findIndex((h) => h.toLowerCase().startsWith(prefix));
  const skipped = { warmup: 0, timed: 0, restRows: 0, noteRows: 0, badRows: 0 };
  const byKey = new Map<string, ImportWorkout>();
  const get = (row: string[], i: number) => (i >= 0 ? (row[i] ?? "").trim() : "");

  if (source === "strong") {
    const cNo = col("Workout #");
    const cDate = col("Date");
    const cName = col("Workout Name");
    const cDur = col("Duration", "Workout Duration");
    const cDurSec = col("Duration (sec)");
    const cEx = col("Exercise Name");
    const cOrder = col("Set Order");
    const cW = col("Weight") >= 0 ? col("Weight") : prefixCol("weight (");
    const cWU = col("Weight Unit");
    const cReps = col("Reps");
    const cSec = col("Seconds");
    const cDist = col("Distance") >= 0 ? col("Distance") : prefixCol("distance (");
    const cRpe = col("RPE");
    const headerUnit = cW >= 0 ? unitFrom(table.header[cW].replace(/^weight/i, "")) : null;
    const format = cNo >= 0 ? "Strong (Android, ;)" : cWU >= 0 ? "Strong (older Android)" : "Strong (iOS)";
    const rowUnits = new Set<Unit>();
    for (const row of table.rows) {
      const start = parseWhen(get(row, cDate));
      const exName = get(row, cEx);
      if (!start || !exName) {
        skipped.badRows++;
        continue;
      }
      const order = get(row, cOrder);
      if (/^rest/i.test(order)) {
        skipped.restRows++;
        continue;
      }
      if (/^note/i.test(order)) {
        skipped.noteRows++;
        continue;
      }
      const title = get(row, cName) || "Workout";
      const key = cNo >= 0 ? get(row, cNo) : `${start}|${title}`;
      let w = byKey.get(key);
      if (!w) {
        const dur = cDurSec >= 0 ? parseDuration(get(row, cDurSec), true) : cDur >= 0 ? parseDuration(get(row, cDur)) : null;
        // Strong sometimes keeps a timer running for days ("264h 1m"); only trust sane durations.
        w = { title, start, end: dur && dur > 0 && dur <= 6 * 3600 ? addTime(start, dur) : undefined, exercises: [] };
        byKey.set(key, w);
      }
      const weight = num(get(row, cW));
      const reps = Math.round(num(get(row, cReps)));
      if (!Number.isFinite(weight) || !Number.isFinite(reps)) {
        skipped.badRows++;
        continue;
      }
      const kind: SetKind = /^w/i.test(order) ? "warmup" : /^d/i.test(order) ? "drop" : /^f/i.test(order) ? "failure" : "normal";
      if (kind === "warmup") {
        skipped.warmup++;
        continue;
      }
      if (reps <= 0) {
        // timed (plank) or cardio (distance) sets: Spotter logs weight × reps only
        if (num(get(row, cSec)) > 0 || num(get(row, cDist)) > 0 || weight === 0) skipped.timed++;
        else skipped.badRows++;
        continue;
      }
      const unit = cWU >= 0 ? unitFrom(get(row, cWU)) ?? undefined : undefined;
      if (unit) rowUnits.add(unit);
      const rpe = num(get(row, cRpe));
      pushSet(w, exName, { weight: Math.max(0, weight), reps, kind, ...(rpe > 0 ? { rpe } : {}), ...(unit ? { unit } : {}) });
    }
    const unit = headerUnit ?? (rowUnits.size === 1 ? [...rowUnits][0] : null);
    return finish({ source, format, unit, skipped }, byKey);
  }

  // Hevy
  const cTitle = col("title");
  const cStart = col("start_time");
  const cEnd = col("end_time");
  const cEx = col("exercise_title");
  const cType = col("set_type");
  const cKg = col("weight_kg");
  const cLb = col("weight_lbs", "weight_lb");
  const cReps = col("reps");
  const cRpe = col("rpe");
  const cW = cKg >= 0 ? cKg : cLb;
  const unit: Unit | null = cKg >= 0 ? "kg" : cLb >= 0 ? "lb" : null;
  for (const row of table.rows) {
    const start = parseWhen(get(row, cStart));
    const exName = get(row, cEx);
    if (!start || !exName) {
      skipped.badRows++;
      continue;
    }
    const title = get(row, cTitle) || "Workout";
    const end = parseWhen(get(row, cEnd)) ?? undefined;
    const key = `${title}|${start}|${end ?? ""}`;
    let w = byKey.get(key);
    if (!w) {
      w = { title, start, end: end && end > start ? end : undefined, exercises: [] };
      byKey.set(key, w);
    }
    const type = get(row, cType).toLowerCase();
    if (type === "warmup") {
      skipped.warmup++;
      continue;
    }
    const weight = num(get(row, cW));
    const reps = Math.round(num(get(row, cReps)));
    if (!Number.isFinite(weight) || !Number.isFinite(reps)) {
      skipped.badRows++;
      continue;
    }
    if (reps <= 0) {
      skipped.timed++;
      continue;
    }
    const rpe = num(get(row, cRpe));
    const kind: SetKind = type === "dropset" ? "drop" : type === "failure" ? "failure" : "normal";
    pushSet(w, exName, { weight: Math.max(0, weight), reps, kind, ...(rpe > 0 ? { rpe } : {}) });
  }
  return finish({ source, format: "Hevy", unit, skipped }, byKey);
}

function finish(base: Omit<ParsedFile, "workouts">, byKey: Map<string, ImportWorkout>): ParsedFile {
  const workouts = [...byKey.values()].filter((w) => w.exercises.length).sort((a, b) => a.start.localeCompare(b.start));
  return { ...base, workouts };
}

// ── Unit guess for files that don't say (Strong iOS) ──

export interface UnitGuess {
  unit: Unit;
  sure: boolean;
  why: string;
}

/**
 * kg logs are full of x.5 / x.25 loads (82.5, 61.25); lb logs sit on whole 5s with the
 * 45 lb bar (135, 185, 225) and are heavier on the big lifts.
 */
export function guessUnit(file: ParsedFile, matchedId: (name: string) => string | null): UnitGuess {
  if (file.unit) return { unit: file.unit, sure: true, why: file.source === "hevy" ? `The file has a weight_${file.unit === "kg" ? "kg" : "lbs"} column` : `The file says ${file.unit}` };
  const weights: number[] = [];
  const top: Record<string, number> = {};
  for (const w of file.workouts)
    for (const ex of w.exercises) {
      const id = matchedId(ex.name);
      for (const s of ex.sets) {
        if (s.weight <= 0) continue;
        weights.push(s.weight);
        if (id) top[id] = Math.max(top[id] ?? 0, s.weight);
      }
    }
  if (!weights.length) return { unit: "kg", sure: false, why: "No weights to go by" };
  const fractional = weights.filter((x) => !Number.isInteger(x)).length / weights.length;
  const lbLandmarks = weights.filter((x) => x >= 95 && (x - 45) % 10 === 0).length / weights.length;
  const heavy =
    (top["bench-press"] ?? 0) >= 165 ? `Bench Press up to ${top["bench-press"]}` :
    (top["back-squat"] ?? 0) >= 250 ? `Squat up to ${top["back-squat"]}` :
    (top["deadlift"] ?? 0) >= 290 ? `Deadlift up to ${top["deadlift"]}` :
    (top["overhead-press"] ?? 0) >= 110 ? `Overhead Press up to ${top["overhead-press"]}` : "";
  if (heavy && fractional < 0.2) return { unit: "lb", sure: true, why: `${heavy} reads as lb` };
  if (fractional >= 0.12) return { unit: "kg", sure: fractional > 0.2, why: "Loads like 82.5 read as kg" };
  if (lbLandmarks >= 0.35) return { unit: "lb", sure: false, why: "Loads like 135 and 185 read as lb" };
  return { unit: "kg", sure: false, why: "Loads read as kg" };
}
