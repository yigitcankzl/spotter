import catalogJson from "../../data/exercises.json";
import { loadDB } from "./store";

export interface CatalogExercise {
  id: string;
  name: string;
  pattern: string | null;
  /** Movement sketch: a pattern from lib/movements.ts, optionally "pattern:variant". */
  sketch: string;
  primary: string[];
  secondary: string[];
  equipment: string[];
  category: string;
  description: string;
  wger: { id: number; name: string; author: string | null };
}

export const CATALOG: CatalogExercise[] = catalogJson.exercises as CatalogExercise[];
const BY_ID = new Map(CATALOG.map((e) => [e.id, e]));

export const MUSCLE_GROUPS = [
  "Chest",
  "Lats",
  "Traps",
  "Shoulders",
  "Biceps",
  "Triceps",
  "Quads",
  "Hamstrings",
  "Glutes",
  "Calves",
  "Abs",
] as const;

/** Lifts imported from Strong or Hevy that the catalog doesn't have (stored with the log). */
function customLifts(): CatalogExercise[] {
  return typeof window === "undefined" ? [] : (loadDB().custom ?? []);
}

export function getExercise(id: string): CatalogExercise {
  const ex = BY_ID.get(id) ?? customLifts().find((e) => e.id === id);
  if (!ex) throw new Error(`Unknown exercise id: ${id}`);
  return ex;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\b(the|my|a|an|barbell|bb)\b/g, " ")
    .replace(/s\b/g, "")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Resolve what a person (or the model) calls a lift to a catalog entry.
 * Prefers lifts the user actually trains, so "bench" means Bench Press, not Decline Bench Press.
 */
/**
 * A lift named in a request about today's workout: today's lifts win ("swap squats" on a day with
 * Front Squat means Front Squat, not the catalog's Back Squat). Falls back to the whole catalog.
 */
export function resolveInPlan(query: string, planIds: string[]): CatalogExercise | null {
  const global = resolveExercise(query, planIds);
  if (!global || planIds.includes(global.id)) return global;
  // norm drops plural s on both sides ("squats" and "Front Squat" share "squat").
  const words = norm(query)
    .split(" ")
    .filter((w) => w.length > 1);
  if (!words.length) return global;
  const today = planIds.map((id) => getExercise(id));
  const named = today.filter((e) => words.every((w) => norm(e.name).split(" ").includes(w)));
  // Several of today's lifts match: the one that moves like the catalog's pick first, then plan order.
  return named.find((e) => !!global.pattern && e.pattern === global.pattern) ?? named[0] ?? global;
}

export function resolveExercise(query: string, preferIds: string[] = []): CatalogExercise | null {
  if (!query) return null;
  const direct = BY_ID.get(query) ?? CATALOG.find((e) => e.name.toLowerCase() === query.toLowerCase());
  if (direct) return direct;
  const custom = customLifts().find((e) => e.id === query || e.name.toLowerCase() === query.toLowerCase());
  if (custom) return custom;
  const q = norm(query);
  if (!q) return null;
  const aliases: Record<string, string> = {
    bench: "bench-press",
    squat: "back-squat",
    "back squat": "back-squat",
    deadlift: "deadlift",
    dl: "deadlift",
    ohp: "overhead-press",
    press: "overhead-press",
    "military press": "overhead-press",
    rdl: "romanian-deadlift",
    row: "barbell-row",
    pullup: "pull-up",
    "pull up": "pull-up",
    chinup: "chin-up",
    "chin up": "chin-up",
    pulldown: "lat-pulldown",
    "leg day": "back-squat",
  };
  if (aliases[q]) return BY_ID.get(aliases[q]) ?? null;
  const words = q.split(" ");
  let best: { ex: CatalogExercise; score: number } | null = null;
  for (const ex of CATALOG) {
    const name = norm(ex.name);
    let score = 0;
    if (name === q) score = 100;
    else if (name.includes(q)) score = 60 - (name.length - q.length) / 4;
    else {
      const hits = words.filter((w) => w.length > 1 && name.split(" ").includes(w)).length;
      if (!hits) continue;
      score = (hits / words.length) * 40 - name.split(" ").length;
    }
    if (preferIds.includes(ex.id)) score += 25;
    if (!best || score > best.score) best = { ex, score };
  }
  return best?.ex ?? null;
}
