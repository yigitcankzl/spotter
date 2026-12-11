// Parsed workouts -> Spotter sessions (kg), custom lifts for names the catalog doesn't have,
// and the preview numbers the import sheet shows.

import type { CatalogExercise } from "../catalog";
import { getExercise } from "../catalog";
import { PROGRAM } from "../program";
import { updateDB } from "../store";
import type { DB, Session } from "../types";
import { toKg, type Unit } from "../units";
import { guessUnit, parseExport, type ParsedFile, type UnitGuess } from "./formats";
import { matchExercise, normName, type Match } from "./match";

/** Imported sessions carry their own workout name in the day key: "log:Push Day". */
export const LOG_DAY_PREFIX = "log:";

/** A program-day stand-in for an imported session, so lists can show "Push Day" instead of a plan day. */
export function loggedDay(key: string) {
  if (!key.startsWith(LOG_DAY_PREFIX)) return null;
  const name = key.slice(LOG_DAY_PREFIX.length) || "Workout";
  return { key, name, focus: "From your log", weekday: -1, exercises: [] };
}

export interface LiftRow {
  /** the name as written in the file */
  name: string;
  sets: number;
  sessions: number;
  match: Match;
  /** what the lifter chose in the preview: a catalog id, or null for a custom lift */
  chosen: string | null;
}

export interface ImportPreview {
  file: ParsedFile;
  fileName: string;
  unitGuess: UnitGuess;
  lifts: LiftRow[];
  sessions: number;
  sets: number;
  firstDate: string;
  lastDate: string;
}

export function previewImport(text: string, fileName = ""): ImportPreview {
  const file = parseExport(text);
  if (!file.workouts.length) throw new Error("No sets with weight and reps were found in this file.");
  const rows = new Map<string, LiftRow>();
  for (const w of file.workouts)
    for (const ex of w.exercises) {
      let row = rows.get(ex.name);
      if (!row) {
        const match = matchExercise(ex.name);
        row = { name: ex.name, sets: 0, sessions: 0, match, chosen: match.id };
        rows.set(ex.name, row);
      }
      row.sets += ex.sets.length;
      row.sessions++;
    }
  const lifts = [...rows.values()].sort((a, b) => b.sets - a.sets);
  const ids = new Map(lifts.map((l) => [l.name, l.chosen]));
  return {
    file,
    fileName,
    unitGuess: guessUnit(file, (n) => ids.get(n) ?? null),
    lifts,
    sessions: file.workouts.length,
    sets: lifts.reduce((n, l) => n + l.sets, 0),
    firstDate: file.workouts[0].start.slice(0, 10),
    lastDate: file.workouts.at(-1)!.start.slice(0, 10),
  };
}

const slug = (s: string) => normName(s).replace(/ /g, "-").slice(0, 48) || "lift";

/** A lift the catalog doesn't have: kept as-is, drawn with the generic sketch. */
export function customExercise(name: string, source: string): CatalogExercise {
  return {
    id: `custom-${slug(name)}`,
    name: name.trim(),
    pattern: null,
    sketch: "generic",
    primary: [],
    secondary: [],
    equipment: [],
    category: "Custom",
    description: `Imported from ${source}. Not in Spotter's exercise catalog, so it has no muscle groups or form notes.`,
    wger: { id: 0, name: name.trim(), author: null },
  };
}

const roundKg = (kg: number) => Math.round(kg * 10000) / 10000;

/** Builds sessions in kg from the preview, with the lifter's unit and match choices. */
export function buildSessions(p: ImportPreview, unit: Unit): { sessions: Session[]; custom: CatalogExercise[] } {
  const source = p.file.source === "hevy" ? "Hevy" : "Strong";
  const chosen = new Map(p.lifts.map((l) => [l.name, l.chosen]));
  const custom = new Map<string, CatalogExercise>();
  const idFor = (name: string) => {
    const id = chosen.get(name);
    if (id) return id;
    const c = customExercise(name, source);
    custom.set(c.id, c);
    return c.id;
  };
  const used = new Set<string>();
  const sessions: Session[] = p.file.workouts.map((w) => {
    const date = w.start.slice(0, 10);
    let id = `${date}-${p.file.source}-${slug(w.title)}`;
    for (let n = 2; used.has(id); n++) id = `${date}-${p.file.source}-${slug(w.title)}-${n}`;
    used.add(id);
    const startedAt = new Date(w.start).toISOString();
    const exercises: Session["exercises"] = [];
    for (const ex of w.exercises) {
      const exerciseId = idFor(ex.name);
      const sets = ex.sets.map((s) => ({ kg: roundKg(toKg(s.weight, s.unit ?? unit)), reps: s.reps, done: true, at: startedAt }));
      // Two names mapped to one catalog lift in the same workout: one entry, sets in order.
      const same = exercises.find((e) => e.exerciseId === exerciseId);
      if (same) same.sets.push(...sets);
      else exercises.push({ exerciseId, sets });
    }
    return {
      id,
      date,
      // A workout named like a program day (a Spotter export read back) rejoins that day.
      dayKey: PROGRAM.find((d) => d.name === w.title)?.key ?? `${LOG_DAY_PREFIX}${w.title}`,
      status: "done" as const,
      startedAt,
      ...(w.end ? { finishedAt: new Date(w.end).toISOString() } : {}),
      exercises,
    };
  });
  return { sessions, custom: [...custom.values()] };
}

/**
 * Writes the import into the log. "replace" swaps out everything (the demo data, or the lifter's own
 * log when they ask); "merge" adds to their log and skips workouts already there (same id).
 */
export function applyImport(p: ImportPreview, unit: Unit, mode: "replace" | "merge") {
  const { sessions, custom } = buildSessions(p, unit);
  return updateDB((db: DB) => {
    const keep = mode === "merge" && !db.demo ? db.sessions : [];
    const have = new Set(keep.map((s) => s.id));
    const added = sessions.filter((s) => !have.has(s.id));
    db.demo = false;
    db.lifter = { ...db.lifter, name: mode === "merge" ? db.lifter.name : "" };
    db.sessions = [...keep, ...added].sort((a, b) => a.date.localeCompare(b.date));
    const customs = new Map((mode === "merge" ? db.custom ?? [] : []).map((c) => [c.id, c]));
    for (const c of custom) customs.set(c.id, c);
    db.custom = [...customs.values()];
    return { added: added.length, skipped: sessions.length - added.length, custom: custom.length };
  });
}

/** Display name for a lift id (catalog or custom), for the preview's pickers. */
export const liftName = (id: string) => {
  try {
    return getExercise(id).name;
  } catch {
    return id;
  }
};
