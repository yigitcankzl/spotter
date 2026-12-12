// Client-side tools for OpenUI Query()/Mutation(). Every number a screen shows comes from here.

import { CATALOG, MUSCLE_GROUPS, getExercise, resolveExercise, resolveInPlan } from "./catalog";
import { addDays, daysBetween, isoDate, mondayOf, parseDate, relativeDay, shortDate, weekdayName } from "./dates";
import { PROGRAM, PROGRAM_NAME, activeProgram, programExerciseIds, spreadWeekdays, type ProgramDay } from "./program";
import { emitSetLogged, loadDB, updateDB } from "./store";
import type { AdjustChange, DB, LoggedSet, Program, ProgramEdit, Session, SessionExercise } from "./types";
import { FORM_GUIDES, FORM_SOURCE } from "./form-guides";
import { bodyParts, hurts, painParts } from "./pain";
// Import, units: imported sessions name their own day; weights leave the tools in the lifter's unit.
import { loggedDay } from "./import/apply";
import { currentUnit, localizeResult, snapKg, stepInUnit, stepKgForUnit, withUnits } from "./units";

type Args = Record<string, unknown>;

const r1 = (n: number) => Math.round(n * 10) / 10;
const roundHalf = (n: number) => Math.round(n * 2) / 2;
export const e1rm = (kg: number, reps: number) => (reps <= 1 ? kg : roundHalf(kg * (1 + reps / 30)));
const fmtKg = (kg: number) => (Number.isInteger(kg) ? String(kg) : kg.toFixed(1).replace(/\.0$/, ""));
const fmtSet = (s: { kg: number; reps: number }) => (s.kg > 0 ? `${fmtKg(s.kg)} × ${s.reps}` : `BW × ${s.reps}`);
/** Sets in a few words: "3 × 5 @ 32.5" when they match, "32.5 × 5, 5, 4" when only the reps differ. */
export function fmtSets(sets: { kg: number; reps: number }[]) {
  const runs: { kg: number; reps: number[] }[] = [];
  for (const s of sets) {
    const last = runs.at(-1);
    if (last && last.kg === s.kg) last.reps.push(s.reps);
    else runs.push({ kg: s.kg, reps: [s.reps] });
  }
  return runs
    .map(({ kg, reps }) => {
      const w = kg > 0 ? fmtKg(kg) : "BW";
      return reps.length > 1 && reps.every((r) => r === reps[0]) ? `${reps.length} × ${reps[0]} @ ${w}` : `${w} × ${reps.join(", ")}`;
    })
    .join("; ");
}

function todayIso() {
  return isoDate(new Date());
}

function str(v: unknown, fallback = "") {
  return typeof v === "string" ? v : v == null ? fallback : String(v);
}
function num(v: unknown, fallback: number) {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

const doneSets = (ex: SessionExercise) => ex.sets.filter((s) => s.done);

const programDays = (db = loadDB()) => activeProgram(db)?.days ?? [];
const progIds = () => programExerciseIds(loadDB());

/** A program day by key: the active program, then the demo one, then a stub named after the session. */
function dayByKey(key: string, name?: string): ProgramDay {
  return (
    programDays().find((d) => d.key === key) ??
    PROGRAM.find((d) => d.key === key) ??
    loggedDay(key) ?? { key, name: name || "Workout", focus: "", weekday: 0, exercises: [] }
  );
}
const sessionDay = (s: Session) => dayByKey(s.dayKey, s.dayName);

/** A workout name without emoji or case ("Legs 🦵" and "legs" are the same workout). */
const cleanName = (n: string) => n.replace(/[^\p{L}\p{N} '&()+\/-]/gu, "").replace(/\s+/g, " ").trim();

/**
 * Was session `s` the same workout as a day? Same program day, the same name (an imported "Push" and the
 * program's "Push"), or mostly the same lifts. So a program built from imported history compares with it.
 */
function likeDay(s: Session, day: { key: string; name: string; exercises: { exerciseId: string }[] }) {
  if (s.dayKey === day.key) return true;
  if (cleanName(sessionDay(s).name).toLowerCase() === cleanName(day.name).toLowerCase()) return true;
  const ids = new Set(day.exercises.map((e) => e.exerciseId));
  if (ids.size < 2) return false;
  const shared = s.exercises.filter((e) => ids.has(e.exerciseId) && doneSets(e).length).length;
  return shared >= 2 && shared >= ids.size * 0.6;
}

function finishedSessions(db: DB) {
  return db.sessions.filter((s) => s.status === "done").sort((a, b) => a.date.localeCompare(b.date));
}

/** Last time this exercise was done, before `beforeIso`, optionally on the same program day. */
function lastPerformance(db: DB, exerciseId: string, beforeIso: string, dayKey?: string) {
  const list = db.sessions
    .filter((s) => s.date < beforeIso && (!dayKey || s.dayKey === dayKey))
    .sort((a, b) => b.date.localeCompare(a.date));
  for (const s of list) {
    const ex = s.exercises.find((e) => e.exerciseId === exerciseId);
    if (ex && doneSets(ex).length) return { session: s, sets: doneSets(ex) };
  }
  return null;
}

const LOADED = ["Barbell", "Dumbbell", "Machine", "Smith machine", "Cable", "EZ bar"];
/** A lift you add weight to (not bodyweight, a band or a carry by feel): 0 kg there means "not chosen yet". */
const isLoaded = (id: string) => {
  const e = getExercise(id);
  return e.category === "Custom" || e.equipment.some((x) => LOADED.includes(x));
};
const kind = (id: string) => {
  const eq = getExercise(id).equipment;
  return eq.includes("Dumbbell") ? "db" : eq.includes("Barbell") || eq.includes("EZ bar") || eq.includes("Smith machine") ? "bb" : "machine";
};

/**
 * A first weight for a lift with no history of its own: a similar lift's e1RM (the lift it replaces first),
 * scaled for the equipment and worked back to the target reps, rounded down. Null when nothing is similar.
 * ponytail: fixed equipment ratios (barbell -> one dumbbell 0.4, -> machine 0.8); a per-lift strength table if they read wrong.
 */
const loggedSets = (n: number) => (n === 1 ? "the set you logged" : `the ${n} sets you logged`);

function startFromSimilar(db: DB, toId: string, reps: number, beforeIso: string, fromId?: string | null) {
  if (!isLoaded(toId)) return null;
  const to = getExercise(toId);
  const similar = (id: string) => {
    const e = getExercise(id);
    // Same movement only, even for the lift it replaces: a leg press says nothing about a cable kickback.
    return !!to.pattern && e.pattern === to.pattern && e.primary.some((m) => to.primary.includes(m));
  };
  const ids = [...new Set([...(fromId ? [fromId] : []), ...db.sessions.flatMap((s) => s.exercises.map((e) => e.exerciseId))])].filter(
    (id) => id !== toId && isLoaded(id) && similar(id),
  );
  for (const id of ids) {
    const last = lastPerformance(db, id, beforeIso);
    if (!last) continue;
    const best = Math.max(...last.sets.map((x) => e1rm(x.kg, x.reps)));
    const [a, b] = [kind(id), kind(toId)];
    const ratio = a === b ? 0.9 : a === "bb" && b === "db" ? 0.4 : a === "db" && b === "bb" ? 2 : a === "db" ? 1.6 : b === "db" ? 0.35 : 0.8;
    const raw = (best * ratio) / (1 + reps / 30);
    const grid = currentUnit() === "kg" ? 2.5 : 5 / 2.20462262185;
    const kg = Math.floor(raw / grid) * grid;
    if (kg > 0) return { kg, note: `Start light: from your ${getExercise(id).name}` };
  }
  return null;
}

/** The first weight for a lift: its own last top set, a similar lift scaled, or "pick a weight" (kg 0). */
function startLoad(db: DB, toId: string, reps: number, beforeIso: string, fromId?: string | null) {
  const own = lastPerformance(db, toId, beforeIso);
  if (own) return { kg: Math.max(...own.sets.map((x) => x.kg)), note: "Based on your last session" };
  return (
    startFromSimilar(db, toId, reps, beforeIso, fromId) ?? {
      kg: 0,
      note: isLoaded(toId) ? "New lift: pick a weight you can do for the reps" : "Bodyweight",
    }
  );
}

/** The overload suggestion, on the lifter's plate grid (whole 5 lb in lb). */
function suggestLoad(...args: Parameters<typeof suggestLoadKg>) {
  const s = suggestLoadKg(...args);
  return { ...s, kg: snapKg(s.kg) };
}

/** Progressive overload: add the step if every set hit the target last time (ignoring deloads). */
function suggestLoadKg(db: DB, exerciseId: string, dayKey: string, reps: number, step: number, beforeIso: string, fromId?: string | null) {
  // A weight the lifter accepted on the "Next time" screen wins until the lift is done again.
  const target = db.targets?.[exerciseId];
  if (target && target.date < beforeIso) {
    const since = db.sessions.some((x) => x.date > target.date && x.date < beforeIso && x.exercises.some((e) => e.exerciseId === exerciseId && doneSets(e).length));
    if (!since)
      return { kg: target.kg, note: target.action === "deload" ? "Deload you set last time" : target.action === "add" ? "Next step you set last time" : "Repeat you set last time" };
  }
  const sameDay = db.sessions
    .filter((s) => s.date < beforeIso && !s.deload && likeDay(s, dayByKey(dayKey)))
    .sort((a, b) => b.date.localeCompare(a.date));
  for (const s of sameDay) {
    const ex = s.exercises.find((e) => e.exerciseId === exerciseId);
    if (!ex || !doneSets(ex).length) continue;
    const sets = doneSets(ex);
    const kg = Math.max(...sets.map((x) => x.kg));
    const hitAll = sets.every((x) => x.reps >= reps);
    if (step === 0) return { kg, note: hitAll ? "Same as last time, try one more rep" : "Match last time" };
    return hitAll
      ? { kg: kg + stepKgForUnit(step), note: `+${fmtKg(stepInUnit(step))} ${currentUnit()}: you hit every rep last time` }
      : { kg, note: "Same weight: finish all reps first" };
  }
  return startLoad(db, exerciseId, reps, beforeIso, fromId);
}

/** The day after the last finished one in the active program (the first day after a program change). */
function nextDay(db: DB): ProgramDay | null {
  const days = programDays(db);
  if (!days.length) return null;
  const last = finishedSessions(db)
    .filter((s) => s.date < todayIso() && days.some((d) => d.key === s.dayKey))
    .at(-1);
  if (!last) return days[0];
  return days[(days.findIndex((d) => d.key === last.dayKey) + 1) % days.length];
}

function plannedSession(db: DB, day: ProgramDay, date: string): Session {
  return {
    id: `${date}-${day.key}`,
    date,
    dayKey: day.key,
    dayName: day.name,
    status: "active",
    startedAt: new Date().toISOString(),
    exercises: day.exercises.map((p) => {
      const s = suggestLoad(db, p.exerciseId, day.key, p.reps, p.step, date);
      return {
        exerciseId: p.exerciseId,
        sets: Array.from({ length: p.sets }, () => ({ kg: s.kg, reps: p.reps, done: false })),
      };
    }),
  };
}

function todaysSession(db: DB): Session | undefined {
  const t = todayIso();
  return db.sessions.find((s) => s.date === t);
}

function ensureActiveSession(db: DB): Session {
  const existing = todaysSession(db);
  if (existing?.status === "done") throw new Error("Today's workout is already saved");
  if (existing) return existing;
  const day = nextDay(db);
  if (!day) throw new Error("Build a program first");
  const session = plannedSession(db, day, todayIso());
  db.sessions.push(session);
  return session;
}

// ── get_today_plan ──

function getTodayPlan(args: Args = {}) {
  const db = loadDB();
  const t = todayIso();
  const existing = todaysSession(db);
  // A fresh log has no program yet: an empty plan, and the app offers the program builder.
  const day = (existing ? sessionDay(existing) : nextDay(db)) ?? { key: "none", name: "No program yet", focus: "", weekday: -1, exercises: [] };
  const session = existing ?? plannedSession(db, day, t);
  const lastSameDay = finishedSessions(db).filter((s) => s.date < t && likeDay(s, day)).at(-1);

  const exercises = session.exercises.map((ex) => {
    const info = getExercise(ex.exerciseId);
    const planned = day.exercises.find((p) => p.exerciseId === ex.exerciseId);
    const reps = planned?.reps ?? ex.sets[0]?.reps ?? 10;
    const prev = lastPerformance(db, ex.exerciseId, t, day.key) ?? lastPerformance(db, ex.exerciseId, t);
    const hint = suggestLoad(db, ex.exerciseId, day.key, reps, planned?.step ?? 2.5, t, ex.swappedFrom);
    return {
      id: ex.exerciseId,
      name: info.name,
      muscles: info.primary.join(" · "),
      equipment: info.equipment.join(", "),
      restSec: planned?.restSec ?? 90,
      /** kg added per step by the overload rule; the workout mode's kg stepper uses it */
      step: planned?.step || 2.5,
      reps,
      suggestedKg: hint.kg,
      target: `${ex.sets.length} × ${reps}`,
      note: ex.swappedFrom ? `Swapped in for ${getExercise(ex.swappedFrom).name} · ${hint.note.replace(/^Based on your last session$/, "from your last time")}` : hint.note,
      /** a loaded lift with no weight yet: show "pick a weight", never 0 kg */
      pickWeight: hint.kg <= 0 && isLoaded(ex.exerciseId),
      swappedFrom: ex.swappedFrom ?? null,
      canSwap: !ex.sets.some((s) => s.done),
      alternatives: alternativesFor(ex.exerciseId, session.exercises.map((e) => e.exerciseId), 3).map((a) => ({ name: a.name, why: a.why })),
      doneSets: doneSets(ex).length,
      totalSets: ex.sets.length,
      sets: ex.sets.map((s, i) => {
        const p = prev?.sets[i] ?? prev?.sets.at(-1);
        return {
          index: i,
          prev: p ? fmtSet(p) : "–",
          prevKg: p?.kg ?? null,
          prevReps: p?.reps ?? null,
          kg: s.kg,
          reps: s.reps,
          done: s.done,
        };
      }),
    };
  });

  // Short on time: keep lifts in program order (compounds first) while they fit the minutes.
  const minutes = num(args.minutes, 0);
  const setMinutes = (e: (typeof exercises)[number]) => (e.totalSets * (e.restSec + 40)) / 60;
  let skipped: string[] = [];
  let shown = exercises;
  if (minutes > 0) {
    let used = 0;
    shown = exercises.filter((e, i) => {
      const keep = i === 0 || e.doneSets > 0 || used + setMinutes(e) <= minutes;
      if (keep) used += setMinutes(e);
      return keep;
    });
    skipped = exercises.filter((e) => !shown.includes(e)).map((e) => e.name);
  }
  const total = shown.reduce((n, e) => n + e.totalSets, 0);
  const done = shown.reduce((n, e) => n + e.doneSets, 0);
  const restSum = shown.reduce((n, e) => n + e.totalSets * (e.restSec + 40), 0);
  const scheduled = (parseDate(t).getDay() + 6) % 7 === day.weekday;
  const volumeKg = session.exercises.reduce(
    (v, e) => v + doneSets(e).reduce((a, s) => a + s.kg * s.reps, 0),
    0,
  );

  return {
    date: t,
    dateLabel: `${weekdayName(t)}, ${shortDate(t)}`,
    day: day.name,
    focus: day.focus,
    program: activeProgram(db)?.name ?? "",
    needsProgram: !activeProgram(db),
    status: existing ? (existing.status === "done" ? "done" : done > 0 ? "in progress" : "ready") : "ready",
    scheduledToday: scheduled,
    kicker: !activeProgram(db) ? "First step" : existing?.status === "done" ? "Done today" : scheduled ? "Today" : "Next up",
    lastTime: lastSameDay ? `Last ${day.name}: ${relativeDay(lastSameDay.date, t)}` : `First ${day.name}`,
    estMinutes: Math.round(restSum / 60 / 5) * 5,
    doneSets: done,
    totalSets: total,
    progressPct: total ? Math.round((done / total) * 100) : 0,
    volumeKg: Math.round(volumeKg),
    timeLabel:
      minutes > 0
        ? `${shown.length} of ${exercises.length} lifts, ~${Math.round(restSum / 60 / 5) * 5} min`
        : `${exercises.length} lifts, ~${Math.round(restSum / 60 / 5) * 5} min`,
    skipped: skipped.join(", "),
    skippedLabel: skipped.length ? `Skipped to fit ${minutes} min: ${skipped.join(", ")}` : "",
    exercises: shown,
  };
}

// ── log_set (mutation) ──

function logSet(args: Args) {
  const set = (args.set ?? args) as Args | null;
  if (!set || typeof set !== "object") throw new Error("log_set needs {set: {exercise, index, kg, reps}}");
  const exercise = resolveInPlan(str(set.exercise), todaysSession(loadDB())?.exercises.map((e) => e.exerciseId) ?? progIds());
  if (!exercise) throw new Error(`Unknown exercise: ${str(set.exercise)}`);
  const index = Math.max(0, Math.floor(num(set.index, 0)));
  const kg = Math.max(0, num(set.kg, 0));
  const reps = Math.max(0, Math.floor(num(set.reps, 0)));
  const done = set.done !== false;

  const result = updateDB((db) => {
    const session = ensureActiveSession(db);
    session.status = "active";
    let ex = session.exercises.find((e) => e.exerciseId === exercise.id);
    if (!ex) {
      ex = { exerciseId: exercise.id, sets: [] };
      session.exercises.push(ex);
    }
    while (ex.sets.length <= index) ex.sets.push({ kg, reps, done: false });
    const before = bestE1rm(db, exercise.id, session.date);
    const entry: LoggedSet = { kg, reps, done, at: done ? new Date().toISOString() : undefined };
    ex.sets[index] = entry;
    const value = e1rm(kg, reps);
    return { isPR: done && kg > 0 && value > before, e1rm: value };
  });

  const today = todaysSession(loadDB());
  const day = today ? sessionDay(today) : dayByKey("");
  const restSec = day.exercises.find((p) => p.exerciseId === exercise.id)?.restSec ?? 90;
  emitSetLogged({ exercise: exercise.name, restSec, done, at: Date.now() });

  return {
    ok: true,
    exercise: exercise.name,
    set: index + 1,
    logged: done ? fmtSet({ kg, reps }) : null,
    isPR: result.isPR,
    message: done ? (result.isPR ? `New e1RM PR on ${exercise.name}` : `Logged ${fmtSet({ kg, reps })}`) : "Set unchecked",
  };
}

function bestE1rm(db: DB, exerciseId: string, beforeIso?: string) {
  let best = 0;
  for (const s of db.sessions) {
    if (beforeIso && s.date >= beforeIso) continue;
    const ex = s.exercises.find((e) => e.exerciseId === exerciseId);
    if (!ex) continue;
    for (const set of doneSets(ex)) best = Math.max(best, e1rm(set.kg, set.reps));
  }
  return best;
}

// ── swap_exercise (mutation) ──

function swapExercise(args: Args) {
  const a = (args.swap && typeof args.swap === "object" ? args.swap : args) as Args;
  const from = resolveInPlan(str(a.from), todaysSession(loadDB())?.exercises.map((e) => e.exerciseId) ?? progIds());
  const to = resolveExercise(str(a.to));
  if (!from || !to) throw new Error("swap_exercise needs {from, to} exercise names");
  return updateDB((db) => {
    const session = ensureActiveSession(db);
    const ex = session.exercises.find((e) => e.exerciseId === from.id);
    if (!ex) throw new Error(`${from.name} is not in today's workout`);
    if (from.id === to.id) return { ok: true, message: `${to.name} is already in today's workout` };
    if (ex.sets.some((s) => s.done)) throw new Error(`You already logged sets of ${from.name}`);
    const kg = snapKg(startLoad(db, to.id, ex.sets[0]?.reps ?? 8, session.date, from.id).kg);
    ex.swappedFrom = ex.swappedFrom ?? from.id;
    ex.exerciseId = to.id;
    ex.sets = ex.sets.map((s) => ({ kg, reps: s.reps, done: false }));
    return { ok: true, from: from.name, to: to.name, message: `Swapped ${from.name} for ${to.name}` };
  });
}

// ── finish_workout (mutation) ──

function finishWorkout() {
  return updateDB((db) => {
    const session = todaysSession(db);
    if (!session) throw new Error("No workout started today");
    if (session.status === "done") return { ok: true, message: "Workout already saved" };
    session.status = "done";
    session.finishedAt = new Date().toISOString();
    for (const ex of session.exercises) ex.sets = ex.sets.filter((s) => s.done);
    session.exercises = session.exercises.filter((e) => e.sets.length);
    const sets = session.exercises.reduce((n, e) => n + e.sets.length, 0);
    return { ok: true, message: `Workout saved: ${sets} sets` };
  });
}

// ── exercise_history ──

function exerciseHistory(args: Args) {
  const db = loadDB();
  const exercise = resolveExercise(str(args.exercise), progIds());
  const weeks = Math.min(52, Math.max(2, num(args.weeks, 12)));
  if (!exercise) {
    return { found: false, exercise: { id: "", name: str(args.exercise) }, points: [], summary: null, best: null };
  }
  const t = todayIso();
  const since = isoDate(addDays(parseDate(t), -weeks * 7));
  const sessions = db.sessions
    .filter((s) => s.date >= since)
    .sort((a, b) => a.date.localeCompare(b.date));
  let running = bestE1rm(db, exercise.id, since);
  const hadHistory = running > 0;
  const points: { date: string; label: string; day: string; topKg: number; topReps: number; topSet: string; e1rm: number; sets: number; volume: number; isPR: boolean; deload: boolean }[] = [];
  for (const s of sessions) {
    const ex = s.exercises.find((e) => e.exerciseId === exercise.id);
    if (!ex || !doneSets(ex).length) continue;
    const sets = doneSets(ex);
    const top = sets.reduce((a, b) => (e1rm(b.kg, b.reps) > e1rm(a.kg, a.reps) ? b : a));
    const value = e1rm(top.kg, top.reps);
    const isPR: boolean = (points.length > 0 || hadHistory) && value > running;
    running = Math.max(running, value);
    points.push({
      date: s.date,
      label: shortDate(s.date),
      day: sessionDay(s).name,
      topKg: top.kg,
      topReps: top.reps,
      topSet: fmtSet(top),
      e1rm: value,
      sets: sets.length,
      volume: Math.round(sets.reduce((a, x) => a + x.kg * x.reps, 0)),
      isPR,
      deload: !!s.deload,
    });
  }
  if (!points.length) {
    return {
      found: true,
      exercise: { id: exercise.id, name: exercise.name, muscles: exercise.primary.join(" · ") },
      points: [],
      summary: null,
      best: null,
    };
  }
  // Deload sessions are planned light weeks: they don't define the trend, change or latest.
  const working = points.filter((p) => !p.deload);
  const trendPts = working.length ? working : points;
  const best = points.reduce((a, b) => (b.e1rm > a.e1rm ? b : a));
  const heaviest = points.reduce((a, b) => (b.topKg > a.topKg ? b : a));
  const first = trendPts[0];
  const last = trendPts.at(-1)!;
  const deloads = points.length - working.length;
  const change = r1(last.e1rm - first.e1rm);
  // Trend on each week's best e1RM (heavy and volume days differ), skipping deload weeks.
  const weekly = new Map<string, number>();
  for (const p of points) {
    if (p.deload) continue;
    const wk = isoDate(mondayOf(parseDate(p.date)));
    weekly.set(wk, Math.max(weekly.get(wk) ?? 0, p.e1rm));
  }
  const byWeek = [...weekly.values()];
  const recent = byWeek.slice(-2);
  const earlier = byWeek.slice(-4, -2);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const slope = avg(recent) - avg(earlier);
  const trend = !earlier.length ? "new" : slope > 1 ? "up" : slope < -1 ? "down" : "flat";
  const lastSession = db.sessions.find((s) => s.date === last.date)!;
  const lastSets = doneSets(lastSession.exercises.find((e) => e.exerciseId === exercise.id)!);

  return {
    found: true,
    screenTitle: `${exercise.name} progress`,
    exercise: { id: exercise.id, name: exercise.name, muscles: exercise.primary.join(" · ") },
    unit: "kg",
    weeks,
    rangeLabel: `${points[0].label} – ${points.at(-1)!.label}`,
    subtitle: `${exercise.name} · ${points.length} sessions, ${points[0].label} – ${points.at(-1)!.label}`,
    deloadSessions: deloads,
    points,
    best: { e1rm: best.e1rm, e1rmLabel: `${fmtKg(best.e1rm)} kg`, topSet: best.topSet, date: best.date, label: relativeDay(best.date, t) },
    heaviest: { topSet: heaviest.topSet, label: relativeDay(heaviest.date, t) },
    latest: { e1rm: last.e1rm, e1rmLabel: `${fmtKg(last.e1rm)} kg`, topSet: last.topSet, label: relativeDay(last.date, t), sets: lastSets.map(fmtSet).join(", ") },
    // Ready-made Stats with the lift in the label, so a comparison screen can't mix them up.
    stats: {
      best: { label: `${exercise.name} best e1RM`, value: `${fmtKg(best.e1rm)} kg`, hint: `${best.topSet}, ${relativeDay(best.date, t)}`, tone: "pr" },
      latest: { label: `${exercise.name} latest e1RM`, value: `${fmtKg(last.e1rm)} kg`, hint: `${last.topSet}, ${relativeDay(last.date, t)}` },
      change: {
        label: `${exercise.name} change`,
        value: `${change >= 0 ? "+" : ""}${fmtKg(change)} kg`,
        hint: `Over ${Math.max(1, Math.round(daysBetween(first.date, last.date) / 7))} weeks`,
        tone: change > 0 ? "accent" : change < 0 ? "warn" : "default",
      },
      trend: {
        label: `${exercise.name} trend`,
        value: trend === "up" ? "Up" : trend === "down" ? "Down" : trend === "flat" ? "Steady" : "New",
        hint: "Last 2 weeks",
      },
    },
    summary: {
      sessions: points.length,
      prCount: points.filter((p) => p.isPR).length,
      changeKg: change,
      changeLabel: `${change >= 0 ? "+" : ""}${fmtKg(change)} kg`,
      changeHint: `e1RM over ${Math.max(1, Math.round(daysBetween(first.date, last.date) / 7))} weeks${deloads ? ", deloads excluded" : ""}`,
      changePct: first.e1rm ? r1((change / first.e1rm) * 100) : 0,
      trend,
      trendLabel:
        trend === "up" ? "Up" : trend === "down" ? "Down" : trend === "flat" ? "Steady" : "New",
      trendHint: "weekly best, last 2 weeks",
      daysSinceLast: daysBetween(last.date, t),
    },
  };
}

// ── personal_records ──

function personalRecords(args: Args) {
  const db = loadDB();
  const t = todayIso();
  const limit = Math.min(30, Math.max(1, num(args.limit, 8)));
  const best = new Map<string, { kg: number; reps: number; e1rm: number; date: string }>();
  for (const s of db.sessions) {
    for (const ex of s.exercises) {
      for (const set of doneSets(ex)) {
        if (set.kg <= 0) continue;
        const v = e1rm(set.kg, set.reps);
        const cur = best.get(ex.exerciseId);
        if (!cur || v > cur.e1rm || (v === cur.e1rm && s.date < cur.date)) {
          best.set(ex.exerciseId, { kg: set.kg, reps: set.reps, e1rm: v, date: s.date });
        }
      }
    }
  }
  const records = [...best.entries()]
    .map(([id, b]) => ({
      exercise: getExercise(id).name,
      id,
      topSet: fmtSet(b),
      e1rm: b.e1rm,
      date: b.date,
      label: relativeDay(b.date, t),
      recent: daysBetween(b.date, t) <= 14,
    }))
    .sort((a, b) => b.e1rm - a.e1rm)
    .slice(0, limit);
  const recentCount = records.filter((r) => r.recent).length;
  return {
    records,
    screenTitle: "Your PRs",
    liftsLabel: `${records.length} lifts`,
    recentCount,
    subtitle: records.length ? `Best estimated 1RM for your top ${records.length} lifts` : "No sets logged yet",
    recentLabel: recentCount ? `${recentCount} new in the last 2 weeks` : "None in the last 2 weeks",
    stats: {
      recent: { label: "New records", value: recentCount, hint: "Last 2 weeks", tone: recentCount ? "pr" : "default" },
      lifts: { label: "Lifts listed", value: records.length, hint: "Best e1RM each" },
    },
  };
}

// ── weekly_volume ──

function weekCompare(p: number, weeksAgo: number) {
  // This week is compared with last week up to the same weekday.
  const when = weeksAgo === 0 ? "last week" : "the week before";
  return p === 0 ? `Same as ${when}` : `${p > 0 ? "+" : ""}${p}% vs ${when}`;
}

function weeklyVolume(args: Args) {
  const db = loadDB();
  const weeksAgo = Math.max(0, Math.floor(num(args.weeks_ago, 0)));
  const today = parseDate(todayIso());
  const monday = addDays(mondayOf(today), -7 * weeksAgo);
  const prevMonday = addDays(monday, -7);
  const inRange = (s: Session, start: Date, endExclusive: Date) =>
    s.date >= isoDate(start) && s.date < isoDate(endExclusive);

  const tally = (list: Session[]) => {
    const muscles = new Map<string, number>(MUSCLE_GROUPS.map((m) => [m, 0]));
    let sets = 0;
    let volume = 0;
    let reps = 0;
    for (const s of list) {
      for (const ex of s.exercises) {
        const info = getExercise(ex.exerciseId);
        for (const set of doneSets(ex)) {
          sets++;
          reps += set.reps;
          volume += set.kg * set.reps;
          for (const m of info.primary) muscles.set(m, (muscles.get(m) ?? 0) + 1);
          for (const m of info.secondary) muscles.set(m, (muscles.get(m) ?? 0) + 0.5);
        }
      }
    }
    return { muscles, sets, volume: Math.round(volume), reps };
  };

  const thisWeek = db.sessions.filter((s) => inRange(s, monday, addDays(monday, 7)));
  const lastWeek = db.sessions.filter((s) => inRange(s, prevMonday, monday));
  // Same point last week: through the same weekday, for a fair mid-week comparison.
  // Today counts only once something is logged today.
  const loggedToday = db.sessions.some((s) => s.date === todayIso() && s.exercises.some((e) => doneSets(e).length));
  const dayIndex = weeksAgo === 0 ? (today.getDay() + 6) % 7 - (loggedToday ? 0 : 1) : 6;
  const lastWeekToDate = lastWeek.filter((s) => s.date <= isoDate(addDays(prevMonday, dayIndex)));
  const a = tally(thisWeek);
  const b = tally(lastWeek);
  const c = tally(lastWeekToDate);
  const pct = (x: number, y: number) => (y ? Math.round(((x - y) / y) * 100) : 0);

  const muscles = MUSCLE_GROUPS.map((m) => ({
    muscle: m,
    sets: a.muscles.get(m) ?? 0,
    lastWeek: b.muscles.get(m) ?? 0,
  })).sort((x, y) => y.sets - x.sets);

  const days = Array.from({ length: 7 }, (_, i) => {
    const d = isoDate(addDays(monday, i));
    const s = db.sessions.find((x) => x.date === d);
    const sets = s ? s.exercises.reduce((n, e) => n + doneSets(e).length, 0) : 0;
    return {
      day: weekdayName(d).slice(0, 3),
      date: d,
      trained: sets > 0,
      sets,
      label: s ? sessionDay(s).name : "",
      isToday: d === todayIso(),
      isFuture: d > todayIso(),
    };
  });

  return {
    label: weeksAgo === 0 ? "This week" : weeksAgo === 1 ? "Last week" : `${weeksAgo} weeks ago`,
    screenTitle: weeksAgo === 0 ? "This week" : weeksAgo === 1 ? "Last week" : `${weeksAgo} weeks ago`,
    range: `${shortDate(isoDate(monday))} – ${shortDate(isoDate(addDays(monday, 6)))}`,
    sessions: thisWeek.filter((s) => s.exercises.some((e) => doneSets(e).length)).length,
    sets: a.sets,
    reps: a.reps,
    volumeKg: a.volume,
    volumeLabel: `${a.volume.toLocaleString("en-US")} kg`,
    sessionsLabel: `${thisWeek.filter((s) => s.exercises.some((e) => doneSets(e).length)).length} of ${programDays().length}`,
    plannedSessions: programDays().length,
    // Ready-made Stats: each hint describes its own value.
    stats: {
      sessions: { label: "Workouts", value: `${thisWeek.filter((s) => s.exercises.some((e) => doneSets(e).length)).length} of ${programDays().length}`, hint: "Planned" },
      sets: { label: "Sets", value: `${a.sets} sets`, hint: weekCompare(weeksAgo === 0 ? pct(a.sets, c.sets) : pct(a.sets, b.sets), weeksAgo) },
      volume: { label: "Lifted", value: `${a.volume.toLocaleString("en-US")} kg`, hint: weekCompare(weeksAgo === 0 ? pct(a.volume, c.volume) : pct(a.volume, b.volume), weeksAgo) },
    },
    muscles,
    days,
    compare: {
      lastWeekSets: b.sets,
      lastWeekVolumeKg: b.volume,
      lastWeekSessions: lastWeek.length,
      lastWeekToDateSets: c.sets,
      lastWeekToDateVolumeKg: c.volume,
      setsVsSamePointPct: pct(a.sets, c.sets),
      volumeVsSamePointPct: pct(a.volume, c.volume),
      label: weekCompare(weeksAgo === 0 ? pct(a.sets, c.sets) : pct(a.sets, b.sets), weeksAgo),
    },
    sessionsList: thisWeek
      .sort((x, y) => x.date.localeCompare(y.date))
      .map((s) => ({
        date: s.date,
        label: relativeDay(s.date, todayIso()),
        day: sessionDay(s).name,
        sets: s.exercises.reduce((n, e) => n + doneSets(e).length, 0),
        volumeKg: Math.round(s.exercises.reduce((v, e) => v + doneSets(e).reduce((x, y) => x + y.kg * y.reps, 0), 0)),
      })),
  };
}

// ── list_recent_sessions ──

function listRecentSessions(args: Args) {
  const db = loadDB();
  const t = todayIso();
  const limit = Math.min(20, Math.max(1, num(args.limit, 5)));
  const sessions = [...db.sessions]
    .filter((s) => s.exercises.some((e) => doneSets(e).length))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit)
    .map((s) => {
      const sets = s.exercises.reduce((n, e) => n + doneSets(e).length, 0);
      const volume = s.exercises.reduce((v, e) => v + doneSets(e).reduce((x, y) => x + y.kg * y.reps, 0), 0);
      const first = s.exercises.find((e) => doneSets(e).length)!;
      const top = doneSets(first).reduce((a, b) => (b.kg > a.kg ? b : a));
      const minutes = s.finishedAt ? Math.round((Date.parse(s.finishedAt) - Date.parse(s.startedAt)) / 60000) : null;
      return {
        id: s.id,
        date: s.date,
        label: relativeDay(s.date, t),
        day: sessionDay(s).name,
        status: s.status,
        deload: !!s.deload,
        sets,
        volumeKg: Math.round(volume),
        minutes,
        topLift: `${getExercise(first.exerciseId).name} ${fmtSet(top)}`,
        exercises: s.exercises.filter((e) => doneSets(e).length).map((e) => getExercise(e.exerciseId).name).join(", "),
      };
    });
  return { sessions };
}

// ── search_exercises / exercise_info ──

/** Muscle words people use for a region: "legs" is the leg muscles, not every lift with "leg" in its name. */
const MUSCLE_REGIONS: Record<string, { name: string; muscles: string[] }> = {
  legs: { name: "Leg", muscles: ["Quads", "Hamstrings", "Glutes", "Calves"] },
  "lower body": { name: "Lower-body", muscles: ["Quads", "Hamstrings", "Glutes", "Calves"] },
  "upper body": { name: "Upper-body", muscles: ["Chest", "Lats", "Traps", "Shoulders", "Biceps", "Triceps"] },
  arms: { name: "Arm", muscles: ["Biceps", "Triceps"] },
  back: { name: "Back", muscles: ["Lats", "Traps"] },
  core: { name: "Core", muscles: ["Abs"] },
};
const regionOf = (x: string) => MUSCLE_REGIONS[x.replace(/^(leg|arm)$/, "$1s").replace(/-/, " ").replace(/ day$/, "")];

function searchExercises(args: Args) {
  let q = str(args.query).toLowerCase().trim();
  let muscle = str(args.muscle).toLowerCase().trim();
  // "legs" as the query is a region, not a word to find in lift names (Hanging Leg Raise is abs).
  if (!muscle && regionOf(q)) [muscle, q] = [q, ""];
  const region = regionOf(muscle);
  // One kind of equipment or several ("machine, cable, bodyweight"): a lift with any of them.
  const equipment = (Array.isArray(args.equipment) ? args.equipment.map(String) : str(args.equipment).split(/,|\/|\bor\b|\band\b/))
    .map((x) => x.toLowerCase().trim().replace(/s$/, ""))
    .filter(Boolean);
  // One pattern or several ("squat, lunge" or an array).
  const exclude = (Array.isArray(args.exclude_pattern) ? args.exclude_pattern.map(String) : str(args.exclude_pattern).split(/[,|]/))
    .map((x) => x.toLowerCase().trim())
    .filter(Boolean);
  const limit = Math.min(20, Math.max(1, num(args.limit, 6)));
  const pain = bodyParts(str(args.pain));
  const words = q.split(/\s+/).filter(Boolean);
  const results = CATALOG.filter((e) => {
    if (muscle && !e.primary.some((m) => m.toLowerCase() === muscle || region?.muscles.includes(m))) return false;
    if (equipment.length && !equipment.some((want) => e.equipment.some((x) => x.toLowerCase().includes(want)))) return false;
    if (exclude.some((x) => (e.pattern ?? "").toLowerCase().includes(x))) return false;
    if (hurts(e, pain)) return false;
    if (words.length) {
      const hay = `${e.name} ${e.primary.join(" ")} ${e.equipment.join(" ")} ${e.pattern ?? ""}`.toLowerCase();
      return words.every((w) => hay.includes(w.replace(/s$/, "")));
    }
    return true;
  })
    .sort((a, b) => Number(progIds().includes(b.id)) - Number(progIds().includes(a.id)))
    .slice(0, limit)
    .map((e) => ({
      id: e.id,
      name: e.name,
      muscles: e.primary.join(" · "),
      secondary: e.secondary.join(" · "),
      equipment: e.equipment.join(", "),
      pattern: e.pattern ?? "",
      inProgram: progIds().includes(e.id),
    }));
  const muscleName = MUSCLE_GROUPS.find((m) => m.toLowerCase() === muscle) ?? (region ? `${region.name} lifts` : "");
  const plural = (x: string) => (x.endsWith("s") ? x : `${x}s`);
  const without = exclude.map(plural);
  const screenTitle = pain.length
    ? `${muscleName || "Lifts"} that spare your ${pain.join(" and ")}`
    : without.length
    ? `${muscleName || "Lifts"} without ${without.length > 1 ? `${without.slice(0, -1).join(", ")} or ${without.at(-1)}` : without[0]}`
    : muscleName
      ? region ? `${region.name} exercises` : `${muscleName} exercises`
      : q
        ? `Exercises: ${q}`
        : "Exercises";
  return { results, count: results.length, screenTitle };
}

function exerciseInfo(args: Args) {
  const e = resolveExercise(str(args.exercise), progIds());
  if (!e) return { found: false, name: str(args.exercise) };
  const db = loadDB();
  const last = lastPerformance(db, e.id, isoDate(addDays(new Date(), 1)));
  return {
    found: true,
    id: e.id,
    name: e.name,
    muscles: e.primary.join(" · "),
    secondary: e.secondary.join(" · "),
    equipment: e.equipment.join(", "),
    pattern: e.pattern ?? "",
    description: e.description,
    inProgram: progIds().includes(e.id),
    lastDone: last ? `${relativeDay(last.session.date, todayIso())}: ${last.sets.map(fmtSet).join(", ")}` : "Not in your log yet",
    bestE1rm: bestE1rm(db, e.id) || null,
    source: `wger exercise #${e.wger.id}${e.wger.author ? ` by ${e.wger.author}` : ""}, CC-BY-SA 4.0`,
    sourceUrl: `https://wger.de/en/exercise/${e.wger.id}/view/`,
  };
}

// ── swap_options ──

/** Catalog alternatives that train the same primary muscles, best matches first. */
function alternativesFor(exerciseId: string, excludeIds: string[], limit: number, pain: string[] = []) {
  const from = getExercise(exerciseId);
  const sameMuscles = (e: (typeof CATALOG)[number]) => e.primary.some((m) => from.primary.includes(m));
  // A sore body part rules lifts out here, in code (knee pain never offers a squat or a sumo deadlift).
  return CATALOG.filter((e) => e.id !== from.id && !excludeIds.includes(e.id) && sameMuscles(e) && !hurts(e, pain))
    .map((e) => {
      const samePattern = !!from.pattern && e.pattern === from.pattern;
      const sameEquip = e.equipment.some((x) => from.equipment.includes(x));
      const score = (samePattern ? 4 : 0) + (sameEquip ? 2 : 0) + (e.primary.join() === from.primary.join() ? 1 : 0);
      const why = [samePattern ? "Same movement" : "Same muscles", sameEquip ? "same equipment" : e.equipment.join(", ")].join(" · ");
      return { e, score, why };
    })
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ e, why }) => ({ id: e.id, name: e.name, muscles: e.primary.join(" · "), equipment: e.equipment.join(", "), pattern: e.pattern ?? "", why }));
}

function swapOptions(args: Args) {
  const db = loadDB();
  const next = nextDay(db);
  const plan = todaysSession(db) ?? (next ? plannedSession(db, next, todayIso()) : { exercises: [] as SessionExercise[] });
  const ids = plan.exercises.map((e) => e.exerciseId);
  const from = resolveInPlan(str(args.exercise), ids);
  if (!from) return { found: false, from: { name: str(args.exercise) }, options: [], subtitle: "" };
  const inToday = plan.exercises.find((e) => e.exerciseId === from.id);
  const pain = bodyParts(str(args.pain));
  const options = alternativesFor(from.id, ids, Math.min(8, Math.max(2, num(args.limit, 5))), pain);
  return {
    found: true,
    from: { name: from.name, muscles: from.primary.join(" · "), equipment: from.equipment.join(", ") },
    inToday: !!inToday,
    canSwap: !!inToday && !inToday.sets.some((s) => s.done),
    status: !inToday ? `${from.name} is not in today's workout` : inToday.sets.some((s) => s.done) ? `Sets of ${from.name} are already logged` : "",
    screenTitle: `Swap ${from.name}`,
    subtitle: `Alternatives for ${from.name} · ${from.primary.join(" · ")}${pain.length ? ` · nothing that loads your ${pain.join(" or ")}` : ""}`,
    options,
  };
}

// ── workout_summary ──

function sessionVolume(s: Session) {
  return Math.round(s.exercises.reduce((v, e) => v + doneSets(e).reduce((x, y) => x + y.kg * y.reps, 0), 0));
}

function workoutSummary() {
  const db = loadDB();
  const t = todayIso();
  const session = todaysSession(db);
  const done = session ? session.exercises.filter((e) => doneSets(e).length) : [];
  if (!session || !done.length) {
    return { found: false, status: "empty", title: "No sets yet", screenTitle: "No sets yet", subtitle: "Log a set on today's workout first", prs: [], lifts: [] };
  }
  const day = sessionDay(session);
  const prev = finishedSessions(db).filter((s) => s.date < t && !s.deload && likeDay(s, day)).at(-1);
  const sets = done.reduce((n, e) => n + doneSets(e).length, 0);
  const volume = sessionVolume(session);
  // Compare with the same lifts last time, so a half-finished workout isn't measured against a full one.
  const doneIds = new Set(done.map((e) => e.exerciseId));
  const prevVolume = prev
    ? Math.round(prev.exercises.filter((e) => doneIds.has(e.exerciseId)).reduce((v, e) => v + doneSets(e).reduce((x, y) => x + y.kg * y.reps, 0), 0))
    : 0;
  const pct = prevVolume ? Math.round(((volume - prevVolume) / prevVolume) * 100) : 0;
  const prs = done.flatMap((e) => {
    const top = doneSets(e).reduce((a, b) => (e1rm(b.kg, b.reps) > e1rm(a.kg, a.reps) ? b : a));
    const before = bestE1rm(db, e.exerciseId, t);
    return top.kg > 0 && before > 0 && e1rm(top.kg, top.reps) > before
      ? [{ exercise: getExercise(e.exerciseId).name, topSet: fmtSet(top), e1rm: e1rm(top.kg, top.reps), label: "Today", recent: true }]
      : [];
  });
  const lifts = done.map((e) => {
    // Last time: this lift in the same workout, else the last time it was done at all (e.g. a swapped-in lift).
    const same = prev?.exercises.find((x) => x.exerciseId === e.exerciseId && doneSets(x).length);
    const any = same ? null : lastPerformance(db, e.exerciseId, t);
    const pSets = same ? doneSets(same) : (any?.sets ?? []);
    const today = doneSets(e);
    const best = (xs: LoggedSet[]) => xs.reduce((a, b) => (e1rm(b.kg, b.reps) > e1rm(a.kg, a.reps) ? b : a));
    const diff = pSets.length ? r1(e1rm(best(today).kg, best(today).reps) - e1rm(best(pSets).kg, best(pSets).reps)) : null;
    return {
      name: getExercise(e.exerciseId).name,
      today: fmtSets(today),
      last: pSets.length ? `${fmtSets(pSets)}${any ? ` (${relativeDay(any.session.date, t).toLowerCase()})` : ""}` : "Not in your log before",
      change: diff === null ? "First time" : diff === 0 ? "Same" : `${diff > 0 ? "+" : ""}${fmtKg(diff)} kg e1RM`,
      trend: diff === null ? "new" : diff > 0 ? "up" : diff < 0 ? "down" : "flat",
    };
  });
  // Time from the first logged set to the save (or now): what the lifter actually spent, however short.
  const firstAt = Math.min(...done.flatMap((e) => doneSets(e).map((x) => (x.at ? Date.parse(x.at) : Infinity))), Date.parse(session.startedAt));
  const endAt = session.finishedAt ? Date.parse(session.finishedAt) : Date.now();
  const minutes = Math.max(0, Math.round((endAt - firstAt) / 60000));
  const minutesLabel = minutes < 1 ? "Under a minute" : `${minutes} min`;
  // No PR: say how close the best lift came instead of a bare "none".
  const closest = done
    .map((e) => {
      const top = doneSets(e).reduce((a, b) => (e1rm(b.kg, b.reps) > e1rm(a.kg, a.reps) ? b : a));
      const before = bestE1rm(db, e.exerciseId, t);
      return { name: getExercise(e.exerciseId).name, pct: before > 0 && top.kg > 0 ? Math.round((e1rm(top.kg, top.reps) / before) * 100) : 0 };
    })
    .filter((x) => x.pct > 0)
    .sort((a, b) => b.pct - a.pct)[0];
  const noPr = closest ? `Closest: ${closest.name} at ${closest.pct}% of its best` : "First time for these lifts";
  return {
    found: true,
    status: session.status === "done" ? "saved" : "open",
    statusLabel: session.status === "done" ? "Saved to your log" : "Not saved yet",
    title: day.name,
    screenTitle: session.status === "done" ? `${day.name} saved` : `Finish ${day.name}`,
    subtitle: `${weekdayName(t)}, ${shortDate(t)}${prev ? ` · vs ${relativeDay(prev.date, t)}` : ""}`,
    sets,
    setsLabel: `${sets} sets`,
    lifts,
    volumeKg: volume,
    volumeLabel: `${volume.toLocaleString("en-US")} kg`,
    compareLabel: prevVolume ? (pct === 0 ? `Same as last ${day.name}` : `${pct > 0 ? "+" : ""}${pct}% vs last ${day.name}`) : prev ? `Different lifts from last ${day.name}` : `First ${day.name}`,
    minutes,
    minutesLabel,
    prs,
    prCount: prs.length,
    prLabel: prs.length ? `${prs.length} new PR${prs.length > 1 ? "s" : ""}` : noPr,
    prEmpty: noPr,
    stats: {
      sets: { label: "Sets", value: `${sets} sets`, hint: day.name },
      volume: { label: "Lifted", value: `${volume.toLocaleString("en-US")} kg`, hint: prevVolume ? (pct === 0 ? `Same as last ${day.name}` : `${pct > 0 ? "+" : ""}${pct}% vs last ${day.name}`) : prev ? `Different lifts from last ${day.name}` : `First ${day.name}`, tone: "accent" },
      prs: { label: "PRs today", value: prs.length, hint: prs.length ? "Best e1RM beaten" : noPr, tone: prs.length ? "pr" : "default" },
      minutes: { label: "Time", value: minutesLabel, hint: session.status === "done" ? "First set to save" : "Since the first set" },
    },
  };
}

// ── session_detail ──

function sessionDetail(args: Args) {
  const db = loadDB();
  const t = todayIso();
  const ago = Math.max(0, Math.floor(num(args.ago, 0)));
  const list = [...db.sessions]
    .filter((s) => s.exercises.some((e) => doneSets(e).length) && (s.status === "done" || s.date < t))
    .sort((a, b) => b.date.localeCompare(a.date));
  const s = list[ago];
  if (!s) return { found: false, title: "No workouts yet", screenTitle: "No workouts yet", subtitle: "", lifts: [] };
  const day = sessionDay(s);
  const prev = list.slice(ago + 1).find((x) => likeDay(x, day));
  const sets = s.exercises.reduce((n, e) => n + doneSets(e).length, 0);
  const volume = sessionVolume(s);
  const minutes = s.finishedAt ? Math.round((Date.parse(s.finishedAt) - Date.parse(s.startedAt)) / 60000) : null;
  const pv = prev ? sessionVolume(prev) : 0;
  const pct = pv ? Math.round(((volume - pv) / pv) * 100) : 0;
  const compare = !pv ? "" : pct === 0 ? `Same as last ${day.name}` : `${pct > 0 ? "+" : ""}${pct}% vs last ${day.name}`;
  return {
    found: true,
    title: day.name,
    screenTitle: ago === 0 ? "Last workout" : ago === 1 ? "The workout before" : `${day.name}, ${shortDate(s.date)}`,
    date: s.date,
    subtitle: `${weekdayName(s.date)}, ${shortDate(s.date)} · ${daysBetween(s.date, t) <= 1 ? relativeDay(s.date, t) : `${daysBetween(s.date, t)} days ago`}${s.deload ? " · deload week" : ""}`,
    deload: !!s.deload,
    sets,
    setsLabel: `${sets} sets`,
    volumeKg: volume,
    volumeLabel: `${volume.toLocaleString("en-US")} kg`,
    minutesLabel: minutes ? `${minutes} min` : "",
    compareLabel: compare,
    stats: {
      workout: { label: "Workout", value: day.name, hint: `${weekdayName(s.date)}, ${shortDate(s.date)}` },
      sets: { label: "Sets", value: `${sets} sets`, hint: `${s.exercises.filter((e) => doneSets(e).length).length} lifts` },
      volume: { label: "Lifted", value: `${volume.toLocaleString("en-US")} kg`, hint: compare || `First ${day.name}`, tone: "accent" },
      minutes: { label: "Time", value: minutes ? `${minutes} min` : "–", hint: minutes ? "Start to save" : "Not timed" },
    },
    lifts: s.exercises
      .filter((e) => doneSets(e).length)
      .map((e) => {
        const ds = doneSets(e);
        const top = ds.reduce((a, b) => (e1rm(b.kg, b.reps) > e1rm(a.kg, a.reps) ? b : a));
        return { name: getExercise(e.exerciseId).name, sets: ds.map(fmtSet).join(", "), top: fmtSet(top), count: ds.length };
      }),
  };
}

// ── form_guide ──

function formGuide(args: Args) {
  const e = resolveExercise(str(args.exercise), progIds());
  if (!e) return { found: false, name: str(args.exercise), steps: [], mistakes: [] };
  const guide = FORM_GUIDES[e.id];
  return {
    found: true,
    hasGuide: !!guide,
    screenTitle: `${e.name} form`,
    name: e.name,
    muscles: e.primary.join(" · "),
    equipment: e.equipment.join(", "),
    setup: guide?.setup ?? "",
    steps: guide?.steps ?? [],
    mistakes: guide?.mistakes ?? [],
    description: guide ? "" : e.description,
    guided: Object.keys(FORM_GUIDES).map((id) => getExercise(id).name).join(", "),
    source: guide ? FORM_SOURCE : `wger exercise #${e.wger.id}${e.wger.author ? ` by ${e.wger.author}` : ""}, CC-BY-SA 4.0`,
    sourceUrl: `https://wger.de/en/exercise/${e.wger.id}/view/`,
  };
}


// ── program_draft / edit_program / save_program ──
// The model writes the program (days, lifts, sets x reps) as the arguments of program_draft. This tool
// checks it against the catalog and the lifter's equipment, fills in rest and load steps, applies the
// edits the lifter made by tapping (swap, remove, add, sets, reps), and returns the screen's data.
// save_program makes the last draft the active program.

const ALWAYS_AVAILABLE = ["Bodyweight", "Bench"];
const EQUIPMENT_WORDS: [RegExp, string[]][] = [
  [/dumbbell|\bdbs?\b/, ["Dumbbell"]],
  [/barbell|(?<!(?:pull|chin)[ -]?up )\bbar\b|rack|powerlift/, ["Barbell", "EZ bar", "Squat rack"]],
  [/cable/, ["Cable"]],
  [/machine|smith/, ["Machine", "Smith machine"]],
  [/band/, ["Resistance band"]],
  [/pull.?up|chin.?up/, ["Pull-up bar"]],
  [/\bdips?\b|dip bar/, ["Dip bars"]],
  [/body ?weight|calisthenics|no equipment/, ["Pull-up bar", "Dip bars"]],
];

/** What the lifter has (allowed: null is a full gym) and what they said they don't ("no barbell"). */
export interface Gear {
  allowed: string[] | null;
  excluded: string[];
}

/** Equipment the lifter named, or a full gym when nothing is named. "no X" / "without X" rules X out. */
export function equipmentLimits(text: string): Gear {
  const excluded = new Set<string>();
  const t = text.toLowerCase().replace(/\b(?:no|without|not? (?:a|any)|don'?t have(?: an?| any)?)\s+([a-z-]+(?:\s+[a-z-]+)?)/g, (whole, what: string) => {
    if (/equipment/.test(what)) return whole;
    const before = excluded.size;
    for (const [re, eq] of EQUIPMENT_WORDS) if (re.test(what)) eq.forEach((e) => excluded.add(e));
    if (/\bbench/.test(what)) excluded.add("Bench");
    return excluded.size > before ? " " : whole;
  });
  const set = new Set(ALWAYS_AVAILABLE);
  let named = false;
  for (const [re, eq] of EQUIPMENT_WORDS)
    if (re.test(t)) {
      named = true;
      eq.forEach((e) => set.add(e));
    }
  // Barbells plus cables or machines means a gym: everything is there (pull-up bar, dip bars...).
  const gym = !named || (set.has("Barbell") && (set.has("Cable") || set.has("Machine")));
  return { allowed: gym ? null : [...set].filter((x) => !excluded.has(x)), excluded: [...excluded] };
}
const fitsEquipment = (e: (typeof CATALOG)[number], gear: Gear) =>
  (!gear.allowed || e.equipment.every((x) => gear.allowed!.includes(x))) && !e.equipment.some((x) => gear.excluded.includes(x));
const missingEquipment = (e: (typeof CATALOG)[number], gear: Gear) =>
  e.equipment.filter((x) => (gear.allowed && !gear.allowed.includes(x)) || gear.excluded.includes(x));

const COMPOUND = new Set(["squat", "hinge", "lunge", "hip-thrust", "bench", "overhead-press", "row", "pull-up", "leg-press"]);

/** Rest and load step for a lift: long rests for heavy compounds, 5 kg steps for big lower-body lifts. */
function liftDefaults(id: string, reps: number) {
  const e = getExercise(id);
  const pattern = e.sketch.split(":")[0];
  const compound = COMPOUND.has(pattern);
  const restSec = compound ? (reps <= 6 ? 180 : 120) : pattern === "core" ? 60 : 75;
  const eq = e.equipment;
  const step = eq.every((x) => ["Bodyweight", "Pull-up bar", "Dip bars", "Ab wheel"].includes(x))
    ? 0
    : eq.includes("Dumbbell")
      ? 2
      : eq.includes("Barbell") && ["squat", "hinge", "leg-press"].includes(pattern)
        ? 5
        : 2.5;
  return { restSec, step };
}

/** "Goblet Squat 3x10", "bench 5x5", "Lat Pulldown 3 x 8-12" or {exercise, sets, reps}. */
function parseLift(x: unknown): { name: string; sets: number; reps: number } | null {
  if (typeof x === "string") {
    const m = x.match(/^(.*?)[\s,:–-]*(\d+)\s*[x×*]\s*(\d+)(?:\s*[-–]\s*(\d+))?\s*(?:reps?)?\s*$/i);
    if (m) return { name: m[1].trim(), sets: +m[2], reps: +(m[4] ?? m[3]) };
    return x.trim() ? { name: x.trim(), sets: 3, reps: 10 } : null;
  }
  if (x && typeof x === "object") {
    const o = x as Args;
    const name = str(o.exercise ?? o.name);
    return name ? { name, sets: num(o.sets, 3), reps: num(o.reps, 10) } : null;
  }
  return null;
}
const clampSets = (n: number) => Math.min(10, Math.max(1, Math.round(n)));
const clampReps = (n: number) => Math.min(30, Math.max(1, Math.round(n)));
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function planned(id: string, sets: number, reps: number) {
  const r = clampReps(reps);
  return { exerciseId: id, sets: clampSets(sets), reps: r, ...liftDefaults(id, r) };
}

function applyEdit(program: Program, edit: ProgramEdit) {
  const day = program.days.find((d) => sameName(d.name, edit.day));
  if (!day) return;
  const i = day.exercises.findIndex((e) => e.exerciseId === edit.exercise);
  const to = edit.to ? resolveExercise(edit.to) : null;
  if (edit.op === "add" && to && !day.exercises.some((e) => e.exerciseId === to.id)) day.exercises.push(planned(to.id, 3, 10));
  if (i < 0) return;
  const ex = day.exercises[i];
  if (edit.op === "remove") day.exercises.splice(i, 1);
  else if (edit.op === "swap" && to && !day.exercises.some((e) => e.exerciseId === to.id)) day.exercises[i] = planned(to.id, ex.sets, ex.reps);
  else if (edit.op === "sets") ex.sets = clampSets(num(edit.value, ex.sets));
  else if (edit.op === "reps") Object.assign(ex, planned(ex.exerciseId, ex.sets, num(edit.value, ex.reps)));
}

const programSig = (p: Program) => JSON.stringify([p.name, p.days.map((d) => [d.name, d.exercises.map((e) => [e.exerciseId, e.sets, e.reps])])]);
const dayMinutes = (d: ProgramDay) => Math.round(d.exercises.reduce((m, e) => m + e.sets * (e.restSec + 40), 0) / 60 / 5) * 5;
const WEEKDAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const joinNames = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const isAccessory = (id: string) => !COMPOUND.has(getExercise(id).sketch.split(":")[0]);

/**
 * Fit one day the model wrote to the lifter's limits, in code. A lift that needs equipment they don't
 * have is swapped for a catalog lift that fits (or left out). Then, with a time budget, the day is cut
 * to it by the same estimate the warning uses: accessories go first (last ones first), then sets above 3
 * come off, then lifts go from the end down to 4, then sets down to 2, then lifts down to 1.
 * Returns what changed, in words, and adds the same changes to `tally` for the one-line summary.
 */
export function fitDay(day: ProgramDay, minutes: number, gear: Gear, tally: FitTally = newTally()): string[] {
  const notes: string[] = [];
  // A lift swapped in for equipment and then cut for time is named as the lift the model wrote.
  const swappedFor = new Map<string, { from: string; note: string }>();
  const ex = day.exercises;
  for (let i = 0; i < ex.length; i++) {
    const e = getExercise(ex[i].exerciseId);
    if (fitsEquipment(e, gear)) continue;
    const need = missingEquipment(e, gear).join(", ").toLowerCase();
    const ids = ex.map((x) => x.exerciseId);
    const alt = alternativesFor(e.id, ids, 40).find((a) => fitsEquipment(getExercise(a.id), gear));
    if (alt) {
      ex[i] = planned(alt.id, ex[i].sets, ex[i].reps);
      swappedFor.set(alt.id, { from: e.name, note: `${alt.name} instead of ${e.name} (no ${need})` });
    } else {
      ex.splice(i--, 1);
      notes.push(`${e.name} left out (needs ${need})`);
    }
  }
  const kept = () => [...swappedFor].filter(([id]) => ex.some((x) => x.exerciseId === id)).map(([, s]) => s.note);
  tally.left += notes.length;
  if (!(minutes > 0)) {
    tally.swapped += kept().length;
    return [...kept(), ...notes];
  }
  const over = () => dayMinutes(day) > minutes;
  const nameOf = (id: string) => swappedFor.get(id)?.from ?? getExercise(id).name;
  const dropped: string[] = [];
  const setsFrom = new Map<string, number>();
  // Take one set off the lift with the most sets above `floor`; on a tie an accessory, then the later one.
  const fewerSets = (floor: number) => {
    const pick = ex
      .map((e, i) => ({ e, rank: e.sets * 100 + (isAccessory(e.exerciseId) ? 50 : 0) + i }))
      .filter((x) => x.e.sets > floor)
      .sort((a, b) => b.rank - a.rank)[0]?.e;
    if (!pick) return false;
    if (!setsFrom.has(pick.exerciseId)) setsFrom.set(pick.exerciseId, pick.sets);
    pick.sets--;
    return true;
  };
  for (let i = ex.length - 1; over() && ex.length > 2 && i >= 0; i--)
    if (isAccessory(ex[i].exerciseId)) dropped.unshift(nameOf(ex.splice(i, 1)[0].exerciseId));
  while (over() && fewerSets(3));
  while (over() && ex.length > 4) dropped.push(nameOf(ex.pop()!.exerciseId));
  while (over() && fewerSets(2));
  while (over() && ex.length > 1) dropped.push(nameOf(ex.pop()!.exerciseId));
  // "3 sets instead of 4 on Goblet Squat and Kroc Row"
  const bySets = new Map<string, string[]>();
  for (const [id, from] of setsFrom) {
    const to = ex.find((e) => e.exerciseId === id)?.sets;
    if (to !== undefined && to < from) bySets.set(`${to} sets instead of ${from}`, [...(bySets.get(`${to} sets instead of ${from}`) ?? []), getExercise(id).name]);
  }
  const fewer = [...bySets].map(([what, names]) => `${what} on ${joinNames(names)}`);
  const what = [dropped.length ? `left out ${joinNames(dropped)}` : "", ...fewer].filter(Boolean).join("; ");
  tally.swapped += kept().length;
  tally.left += dropped.length;
  for (const [label, names] of bySets) {
    tally.cut += names.length;
    tally.cutTo.add(Number(label.split(" ")[0]));
  }
  return [...kept(), ...notes, ...(what ? [`${day.name}: ${what}, to fit ${minutes} min`] : [])];
}

/** What fitDay changed across the days, counted as it changed them. */
export interface FitTally {
  left: number;
  cut: number;
  cutTo: Set<number>;
  swapped: number;
}
export const newTally = (): FitTally => ({ left: 0, cut: 0, cutTo: new Set(), swapped: 0 });

/** The fit in one line: "Fitted to 45 min: 9 lifts left out, 2 lifts cut to 3 sets, 1 swapped for your equipment". */
export function fitSummary(t: FitTally, minutes: number) {
  const lifts = (n: number) => `${n} lift${n === 1 ? "" : "s"}`;
  const parts = [
    t.left ? `${lifts(t.left)} left out` : "",
    t.cut ? `${lifts(t.cut)} ${t.cutTo.size === 1 ? `cut to ${[...t.cutTo][0]} sets` : "given fewer sets"}` : "",
    t.swapped ? (minutes > 0 ? `${t.swapped} swapped for your equipment` : `${lifts(t.swapped)} swapped`) : "",
  ].filter(Boolean);
  return parts.length ? `Fitted to ${minutes > 0 ? `${minutes} min` : "your equipment"}: ${parts.join(", ")}` : "";
}

function programDraft(args: Args) {
  const name = str(args.name).trim().slice(0, 40) || "My program";
  const minutes = num(args.minutes, 0);
  const equipmentText = Array.isArray(args.equipment) ? args.equipment.join(", ") : str(args.equipment);
  const gear = equipmentLimits(equipmentText);
  const rawDays = Array.isArray(args.days) ? args.days.slice(0, 7) : [];
  const unknown: string[] = [];
  const program: Program = {
    id: "draft",
    name,
    goal: str(args.goal).slice(0, 120),
    days: rawDays.map((d, i) => {
      const o = (d && typeof d === "object" ? d : {}) as Args;
      const lifts = (Array.isArray(o.lifts) ? o.lifts : Array.isArray(o.exercises) ? o.exercises : []).map(parseLift).filter((x) => x !== null);
      const exercises: ProgramDay["exercises"] = [];
      for (const l of lifts.slice(0, 10)) {
        const e = resolveExercise(l.name, progIds());
        if (!e) unknown.push(l.name);
        else if (!exercises.some((x) => x.exerciseId === e.id)) exercises.push(planned(e.id, l.sets, l.reps));
      }
      return { key: `draft-d${i}`, name: str(o.name).trim().slice(0, 40) || `Day ${i + 1}`, focus: "", weekday: 0, exercises };
    }),
  };

  // The model's days fit the lifter's equipment and minutes in code, before their own taps go on top.
  // Each note names its day, so the list under "details" is per day and matches the counts.
  const tally = newTally();
  const fitted = program.days.flatMap((d) => fitDay(d, minutes, gear, tally).map((n) => (n.startsWith(`${d.name}: `) ? n : `${d.name}: ${n}`)));

  // Lifts the lifter changed by tapping, kept across model edits of the same program: matched by name, or
  // carried over when "Change this screen" renamed it (the lifter is told, so no tap is lost silently).
  const db = loadDB();
  // The notice compares with the name before this edit request, so re-runs of the Query say the same thing.
  const from = db.draft?.carry ? db.draft.from : undefined;
  const renamed = !!from && !sameName(from, name) && db.draft!.edits.length > 0;
  const edits = db.draft && (sameName(db.draft.name, name) || db.draft.carry) ? db.draft.edits : [];
  for (const e of edits) applyEdit(program, e);
  const weekdays = spreadWeekdays(program.days.length);
  program.days.forEach((d, i) => {
    d.weekday = weekdays[i] ?? i;
    const count = new Map<string, number>();
    for (const e of d.exercises) for (const m of getExercise(e.exerciseId).primary) count.set(m, (count.get(m) ?? 0) + e.sets);
    d.focus = [...count].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([m]) => m).join(" · ");
  });
  if (!db.draft || !sameName(db.draft.name, name) || programSig(db.draft.last ?? program) !== programSig(program) || !db.draft.last)
    updateDB((x) => {
      x.draft = { name, edits, last: program, carry: x.draft?.carry, from: x.draft?.from };
    });

  const t = todayIso();
  const warnings: string[] = [];
  if (unknown.length) warnings.push(`Not in the exercise catalog, left out: ${unknown.join(", ")}`);
  const days = program.days.map((d) => {
    const ids = d.exercises.map((e) => e.exerciseId);
    const mins = dayMinutes(d);
    if (minutes > 0 && mins > minutes + 5) warnings.push(`${d.name} runs about ${mins} min, over your ${minutes}`);
    const lifts = d.exercises.map((p) => {
      const e = getExercise(p.exerciseId);
      const fits = fitsEquipment(e, gear);
      if (!fits) warnings.push(`${e.name} needs ${missingEquipment(e, gear).join(", ")}`);
      const last = lastPerformance(db, e.id, isoDate(addDays(new Date(), 1)));
      return {
        id: e.id,
        name: e.name,
        sets: p.sets,
        reps: p.reps,
        target: `${p.sets} × ${p.reps}`,
        restLabel: `rest ${Math.floor(p.restSec / 60)}:${String(p.restSec % 60).padStart(2, "0")}`,
        muscles: e.primary.join(" · "),
        equipment: e.equipment.join(", "),
        fits,
        startLabel: last ? `Last time ${fmtSet(last.sets.reduce((a, b) => (b.kg > a.kg ? b : a)))}` : "",
        alternatives: alternativesFor(e.id, ids, 12)
          .filter((a) => fitsEquipment(getExercise(a.id), gear))
          .slice(0, 4)
          .map((a) => ({ name: a.name, why: a.why })),
      };
    });
    const muscles = new Set(d.exercises.flatMap((e) => getExercise(e.exerciseId).primary));
    const addOptions = CATALOG.filter((e) => !ids.includes(e.id) && fitsEquipment(e, gear) && e.primary.some((m) => muscles.has(m)))
      .sort((a, b) => Number(COMPOUND.has(b.sketch.split(":")[0])) - Number(COMPOUND.has(a.sketch.split(":")[0])))
      .slice(0, 5)
      .map((e) => ({ name: e.name, why: e.primary.join(" · ") }));
    return {
      name: d.name,
      weekday: WEEKDAY[d.weekday] ?? "",
      focus: d.focus,
      minutes: mins,
      sets: d.exercises.reduce((n, e) => n + e.sets, 0),
      summary: `${lifts.length} lifts · ${d.exercises.reduce((n, e) => n + e.sets, 0)} sets · ~${mins} min`,
      lifts,
      addOptions,
    };
  });
  const active = activeProgram(db);
  const saved = !!active && programSig({ ...active, name: active.name }) === programSig(program);
  const avg = days.length ? Math.round(days.reduce((m, d) => m + d.minutes, 0) / days.length / 5) * 5 : 0;
  const equipmentLabel = gear.allowed
    ? gear.allowed.filter((x) => !ALWAYS_AVAILABLE.includes(x)).join(", ") || "Bodyweight"
    : `Full gym${gear.excluded.length ? `, no ${gear.excluded[0].toLowerCase()}` : ""}`;
  return {
    found: days.length > 0,
    name,
    screenTitle: name,
    subtitle: `${days.length} day${days.length === 1 ? "" : "s"} a week · ${equipmentLabel} · ~${avg} min a workout`,
    goal: program.goal,
    status: saved ? "active" : "draft",
    statusLabel: saved ? "Your active program" : "Draft: not saved yet",
    minutesTarget: minutes,
    warnings,
    fitted,
    fitSummary: fitSummary(tally, minutes),
    notice: renamed ? `Renamed from “${from}”: your ${edits.length} tap edit${edits.length === 1 ? "" : "s"} carried over` : "",
    days,
    totalSets: days.reduce((n, d) => n + d.sets, 0),
    editCount: edits.length,
    today: t,
  };
}

/** Called before each request: an edit of a program screen carries its taps across a rename; a new ask doesn't. */
export function beginProgramRequest(editingProgram: boolean) {
  const d = loadDB().draft;
  const from = editingProgram ? d?.name : undefined;
  if (d && (!!d.carry !== editingProgram || d.from !== from))
    updateDB((x) => {
      if (!x.draft) return;
      x.draft.carry = editingProgram;
      x.draft.from = from;
    });
}

function editProgram(args: Args) {
  const e = (args.edit && typeof args.edit === "object" ? args.edit : args) as Args;
  const op = str(e.op) as ProgramEdit["op"];
  if (!["swap", "remove", "add", "sets", "reps"].includes(op)) throw new Error("edit_program needs {edit: {op, day, exercise, to, n}}");
  const edit: ProgramEdit = { op, day: str(e.day), exercise: e.exercise ? (resolveExercise(str(e.exercise))?.id ?? str(e.exercise)) : undefined, to: e.to ? str(e.to) : undefined, value: e.n === undefined ? undefined : num(e.n, 0) };
  return updateDB((db) => {
    if (!db.draft) throw new Error("Open a program first");
    const edits = db.draft.edits;
    // Repeated taps on the same stepper keep one edit with the latest value.
    const same = edits.findIndex((x) => (op === "sets" || op === "reps") && x.op === op && x.day === edit.day && x.exercise === edit.exercise);
    if (same >= 0) edits[same] = edit;
    else edits.push(edit);
    return { ok: true, message: op === "add" ? `Added ${edit.to}` : op === "remove" ? "Removed" : op === "swap" ? `Swapped in ${edit.to}` : "Changed" };
  });
}

function saveProgram() {
  return updateDB((db) => {
    const draft = db.draft?.last;
    if (!draft || !draft.days.some((d) => d.exercises.length)) throw new Error("Nothing to save: the program has no lifts");
    const id = `p${Date.now().toString(36)}`;
    db.program = { ...draft, id, days: draft.days.filter((d) => d.exercises.length).map((d, i) => ({ ...d, key: `${id}-d${i}` })) };
    // A planned workout for today that has not started follows the new program.
    const t = todayIso();
    db.sessions = db.sessions.filter((s) => !(s.date === t && !s.exercises.some((e) => doneSets(e).length)));
    return { ok: true, message: `Saved. Next workout: ${db.program.days[0].name}` };
  });
}

/** The active program in one line per day, for the model's prompt (it never sees the log itself). */
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

/**
 * The lifter's own log (an import, or sets logged without a program) for the program builder:
 * workouts a week and each workout's usual lifts with SETSxREPS, from the last 8 weeks.
 */
export function historyContext(db = loadDB()): string {
  const done = finishedSessions(db).filter((s) => !s.deload);
  if (db.demo || done.length < 3) return "";
  const last = done.at(-1)!.date;
  const recent = done.filter((s) => daysBetween(s.date, last) < 56);
  const weeks = Math.min(8, Math.max(1, (daysBetween(recent[0].date, last) + 1) / 7));
  // Workout names as day names, without emoji ("Legs 🦵" -> "Legs").
  const clean = (n: string) => cleanName(n).slice(0, 40) || "Workout";
  const byDay = new Map<string, Session[]>();
  for (const s of recent) byDay.set(clean(sessionDay(s).name), [...(byDay.get(clean(sessionDay(s).name)) ?? []), s]);
  const custom = new Set<string>();
  const weekday = (list: Session[]) => median(list.map((s) => (parseDate(s.date).getDay() + 6) % 7));
  const days = [...byDay.entries()]
    // the workouts they repeat (at least twice), in the order of the week
    .filter(([, list]) => list.length >= 2)
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 6)
    .sort((a, b) => weekday(a[1]) - weekday(b[1]))
    .map(([name, list]) => {
      const seen = new Map<string, { n: number; pos: number; sets: number[]; reps: number[] }>();
      for (const s of list)
        s.exercises.forEach((e, i) => {
          const sets = doneSets(e);
          if (!sets.length) return;
          const x = seen.get(e.exerciseId) ?? { n: 0, pos: 0, sets: [], reps: [] };
          x.n++;
          x.pos += i;
          x.sets.push(sets.length);
          x.reps.push(median(sets.map((y) => y.reps)));
          seen.set(e.exerciseId, x);
        });
      const lifts = [...seen.entries()]
        .filter(([, x]) => x.n >= list.length / 2)
        .sort((a, b) => a[1].pos / a[1].n - b[1].pos / b[1].n)
        .flatMap(([id, x]) => {
          const ex = getExercise(id);
          if (ex.category !== "Custom") return [`${ex.name} ${median(x.sets)}x${median(x.reps)}`];
          custom.add(ex.name);
          return [];
        });
      return { name, lifts };
    });
  if (!days.length) return "";
  // The equipment their workouts already use, so the draft doesn't flag their own lifts.
  const equipment = [...new Set(recent.flatMap((x) => x.exercises.flatMap((e) => getExercise(e.exerciseId).equipment)))].join(", ");
  const joined = days.map((d) => d.name).join(" / ");
  const args = { name: joined.length <= 32 ? joined : `My ${days.length}-day program`, equipment, days };
  const left = custom.size ? ` Left out because they aren't in the catalog: ${[...custom].join(", ")}.` : "";
  return `The lifter's own log: ${recent.length} workouts in the last ${Math.round(weeks)} weeks, about ${r1(recent.length / weeks)} a week. A program from this history is program_draft with exactly these arguments: ${JSON.stringify(args)}.${left}`.slice(0, 2400);
}

export function programContext(question = ""): string {
  const db = loadDB();
  const p = activeProgram(db);
  // Building from history: the program builder gets the lifter's real workouts to copy.
  const history = !p || /\bhistory\b/i.test(question) ? historyContext(db) : "";
  if (!p) return history ? `The lifter has no program yet. ${history}` : "The lifter has no program yet (a fresh log).";
  if (history) return `${history} Their current program is "${p.name}".`;
  return `The lifter's active program is "${p.name}", ${p.days.length} days: ${p.days
    .map((d) => `${d.name}: ${d.exercises.map((e) => `${getExercise(e.exerciseId).name} ${e.sets}x${e.reps}`).join(", ")}`)
    .join("; ")}.`;
}

/** Make the demo program the lifter's own (fresh log, no model needed). */
export function adoptSampleProgram() {
  updateDB((db) => {
    db.program = { id: `p${Date.now().toString(36)}`, name: PROGRAM_NAME, days: PROGRAM.map((d) => ({ ...d, exercises: d.exercises.map((e) => ({ ...e })) })) };
  });
}

// ── Mid-workout change: plan_adjustment (query), apply_adjustment / undo_adjustment (mutations) ──

const list = (v: unknown) => (Array.isArray(v) ? v : v == null || v === "" ? [] : [v]);
const restOf = (day: ProgramDay, id: string) => day.exercises.find((p) => p.exerciseId === id)?.restSec ?? liftDefaults(id, 8).restSec;
const setMin = (rest: number) => (rest + 40) / 60;
// The proposals AdjustCards show, kept in this browser by their signature, so a reloaded or pinned card
// still applies exactly what it shows (stored apart from the log, so a Query run doesn't re-render screens).
const PROPOSALS_KEY = "spotter.adjust.v1";
type Proposal = { date: string; changes: AdjustChange[] };
function loadProposals(): Record<string, Proposal> {
  try {
    return JSON.parse(localStorage.getItem(PROPOSALS_KEY) ?? "{}");
  } catch {
    return {};
  }
}
function storeProposal(sig: string, changes: AdjustChange[]) {
  const t = todayIso();
  const all = Object.fromEntries(Object.entries(loadProposals()).filter(([, p]) => p.date === t));
  all[sig] = { date: t, changes };
  try {
    localStorage.setItem(PROPOSALS_KEY, JSON.stringify(all));
  } catch {
    // storage blocked: the card can still apply until the page reloads
    memoryProposals[sig] = all[sig];
  }
}
const memoryProposals: Record<string, Proposal> = {};
/** The card whose Apply was pressed last (set by AdjustCard just before it runs apply_adjustment). */
let applyingSig: string | null = null;
let lastProposedSig: string | null = null;
export function chooseAdjustment(sig: string | undefined) {
  applyingSig = sig ?? null;
}
/** The proposal a card shows, if it is still today's: otherwise the card says it expired. */
export function liveProposal(sig: string | undefined) {
  if (!sig) return null;
  const p = loadProposals()[sig] ?? memoryProposals[sig];
  return p && p.date === todayIso() ? p : null;
}

function adjustSig(args: Args) {
  const keys = ["drop", "swap", "sets", "avoid_equipment", "minutes", "pain", "request"];
  return JSON.stringify(keys.map((k) => args[k] ?? null));
}

/** What the change would do to today's session. Logged sets are never part of a change. */
function proposeChanges(db: DB, session: Session, args: Args) {
  const day = sessionDay(session);
  const ids = session.exercises.map((e) => e.exerciseId);
  const changes: AdjustChange[] = [];
  const warnings: string[] = [];
  const done = (e: SessionExercise) => doneSets(e).length;
  const changed = (id: string) => changes.some((c) => c.id === id);
  // Lifts already in the workout or picked by an earlier swap: two lifts never become the same one.
  const taken = () => [...ids, ...changes.flatMap((c) => (c.to ? [c.to] : []))];
  const find = (name: unknown) => {
    const x = resolveInPlan(str(name), ids);
    const e = x ? session.exercises.find((s) => s.exerciseId === x.id) : undefined;
    if (!e) warnings.push(`${str(name) || "That lift"} isn't in today's workout`);
    return e;
  };
  const name = (id: string) => getExercise(id).name;
  const setsChange = (e: SessionExercise, n: number, why: string) => {
    const after = Math.max(done(e), Math.min(10, n));
    if (after === e.sets.length || changed(e.exerciseId)) return;
    changes.push({ kind: "sets", id: e.exerciseId, sets: after, label: `${name(e.exerciseId)}: ${e.sets.length} → ${after} sets`, detail: why });
  };
  const drop = (e: SessionExercise, why: string) => {
    if (changed(e.exerciseId)) return;
    if (done(e) >= e.sets.length) return void warnings.push(`${name(e.exerciseId)} is already finished`);
    if (done(e)) return setsChange(e, done(e), `Stop after ${loggedSets(done(e))}`);
    changes.push({ kind: "drop", id: e.exerciseId, label: `Drop ${name(e.exerciseId)}`, detail: why });
  };
  const swap = (e: SessionExercise, to: { id: string; name: string } | null, why: string) => {
    if (changed(e.exerciseId)) return;
    if (done(e)) return void warnings.push(`${name(e.exerciseId)} is already started, so it stays`);
    if (!to) return drop(e, "No alternative fits");
    changes.push({ kind: "swap", id: e.exerciseId, to: to.id, label: `${name(e.exerciseId)} → ${to.name}`, detail: why });
  };

  // Pain: the tool decides which lifts load the sore part, from the body part or the lifter's own words.
  const pain = [...new Set([...bodyParts(str(args.pain)), ...painParts(str(args.request))])];
  const spares = pain.length ? `Spares your ${pain.join(" and ")}` : "";
  for (const d of list(args.drop)) {
    const e = find(d);
    if (e) drop(e, "Not started");
  }
  for (const w of list(args.swap)) {
    const o = (w && typeof w === "object" ? w : { from: w }) as Args;
    const e = find(o.from);
    if (!e) continue;
    let to = o.to ? resolveExercise(str(o.to)) : null;
    if (o.to && !to) warnings.push(`${str(o.to)} isn't in the exercise catalog`);
    if (to && hurts(to, pain)) {
      warnings.push(`${to.name} also loads your ${pain.join(" and ")}, so the app picked another lift`);
      to = null;
      const alt = alternativesFor(e.exerciseId, taken(), 1, pain)[0];
      if (alt) swap(e, alt, `${spares} · ${alt.equipment}`);
      else drop(e, `Loads your ${pain.join(" and ")}, nothing similar spares it`);
      continue;
    }
    if (to && taken().includes(to.id)) {
      warnings.push(`${to.name} is already in today's workout`);
      to = null;
    }
    // A named lift that can't go in: drop instead of guessing (for pain, the closest lift is often the wrong one).
    if (o.to && !to) {
      drop(e, "Not started");
      continue;
    }
    const pick = to ?? alternativesFor(e.exerciseId, taken(), 1, pain)[0] ?? null;
    swap(e, pick, pick ? `${getExercise(pick.id).primary.join(" · ")} · ${getExercise(pick.id).equipment.join(", ")}` : "");
  }
  for (const w of list(args.sets)) {
    const o = (w && typeof w === "object" ? w : {}) as Args;
    const e = find(o.exercise);
    if (e) setsChange(e, Math.round(num(o.sets, e.sets.length)), "Fewer sets");
  }
  for (const e of session.exercises) {
    if (!pain.length || changed(e.exerciseId) || !hurts(getExercise(e.exerciseId), pain) || done(e) >= e.sets.length) continue;
    if (done(e)) {
      setsChange(e, done(e), `Stop after ${loggedSets(done(e))}: it loads your ${pain.join(" and ")}`);
      continue;
    }
    const alt = alternativesFor(e.exerciseId, taken(), 1, pain)[0];
    if (alt) swap(e, alt, `${spares} · ${alt.equipment}`);
    else drop(e, `Loads your ${pain.join(" and ")}, nothing similar spares it`);
  }
  const avoid = str(args.avoid_equipment).trim().toLowerCase();
  if (avoid) {
    for (const e of session.exercises) {
      if (done(e) || changed(e.exerciseId) || !getExercise(e.exerciseId).equipment.some((x) => x.toLowerCase().includes(avoid))) continue;
      const alt = alternativesFor(e.exerciseId, taken(), 8, pain).find((a) => !a.equipment.toLowerCase().includes(avoid));
      swap(e, alt ?? null, alt ? `No ${avoid} needed · ${alt.equipment}` : "");
    }
  }
  // Time left: keep lifts in order while they fit; a started lift stops early, a later one is cut or dropped.
  const minutes = num(args.minutes, 0);
  if (minutes > 0) {
    let used = 0;
    for (const e of session.exercises) {
      const c = changes.find((x) => x.id === e.exerciseId);
      if (c?.kind === "drop") continue;
      const total = c?.kind === "sets" ? c.sets! : e.sets.length;
      const left = total - done(e);
      if (left <= 0) continue;
      const per = setMin(restOf(day, c?.to ?? e.exerciseId));
      if (used + left * per <= minutes) {
        used += left * per;
        continue;
      }
      const fit = Math.floor((minutes - used) / per);
      used += Math.max(0, fit) * per;
      if (c) changes.splice(changes.indexOf(c), 1);
      if (done(e) || fit >= 2) setsChange(e, done(e) + Math.max(0, fit), `Fits ${minutes} min`);
      else drop(e, `Doesn't fit ${minutes} min`);
    }
  }
  return { changes, warnings };
}

function afterChanges(session: Session, changes: AdjustChange[]) {
  const day = sessionDay(session);
  let lifts = 0, sets = 0, min = 0;
  for (const e of session.exercises) {
    const c = changes.find((x) => x.id === e.exerciseId);
    if (c?.kind === "drop") continue;
    const total = c?.kind === "sets" ? c.sets! : e.sets.length;
    const left = total - doneSets(e).length;
    if (left > 0) lifts++;
    sets += left;
    min += left * setMin(restOf(day, c?.to ?? e.exerciseId));
  }
  return `${lifts} lift${lifts === 1 ? "" : "s"}, ${sets} sets left, ~${Math.max(5, Math.round(min / 5) * 5)} min`;
}

function planAdjustment(args: Args) {
  const db = loadDB();
  const t = todayIso();
  const today = todaysSession(db);
  const next = nextDay(db);
  const session = today ?? (next ? plannedSession(db, next, t) : null);
  const base = { screenTitle: "Change today's workout", request: str(args.request), warnings: [] as string[], changes: [] as AdjustChange[] };
  if (!session) return { ...base, found: false, status: "none", subtitle: "No workout today", keptLabel: "", afterLabel: "" };
  if (session.status === "done") return { ...base, found: false, status: "none", subtitle: "Today's workout is already saved", keptLabel: "", afterLabel: "" };
  const sig = adjustSig(args);
  const logged = session.exercises.reduce((n, e) => n + doneSets(e).length, 0);
  const keptLabel = logged ? (logged === 1 ? "Your logged set stays as it is" : `Your ${logged} logged sets stay as they are`) : "Nothing logged yet";
  const subtitle = `${sessionDay(session).name} · ${keptLabel.toLowerCase()}`;
  if (db.adjust && db.adjust.date === t && db.adjust.sig === sig)
    return { ...base, sig, found: true, status: "applied", statusLabel: "Changed", subtitle, keptLabel, changes: db.adjust.changes, afterLabel: afterChanges(session, []) };
  const { changes, warnings } = proposeChanges(db, session, args);
  if (changes.length) {
    storeProposal(sig, changes);
    lastProposedSig = sig;
  }
  return {
    ...base,
    sig,
    found: true,
    status: changes.length ? "proposed" : "none",
    statusLabel: changes.length ? "Not applied yet" : "Nothing to change",
    subtitle,
    keptLabel,
    changes,
    warnings,
    afterLabel: afterChanges(session, changes),
  };
}

function applyAdjustment() {
  const sig = applyingSig ?? lastProposedSig;
  applyingSig = null;
  const stored = liveProposal(sig ?? undefined);
  if (!sig || !stored || !stored.changes.length) throw new Error("This change card has expired. Ask again for a fresh one.");
  const p = { sig, changes: stored.changes };
  return updateDB((db) => {
    const session = ensureActiveSession(db);
    const before = structuredClone(session.exercises);
    for (const c of p.changes) {
      const e = session.exercises.find((x) => x.exerciseId === c.id);
      if (!e) continue;
      if (c.kind === "drop" && !doneSets(e).length) session.exercises = session.exercises.filter((x) => x !== e);
      if (c.kind === "swap" && !doneSets(e).length) {
        const kg = snapKg(startLoad(db, c.to!, e.sets[0]?.reps ?? 8, session.date, e.exerciseId).kg);
        e.swappedFrom = e.swappedFrom ?? e.exerciseId;
        e.exerciseId = c.to!;
        e.sets = e.sets.map((s) => ({ kg, reps: s.reps, done: false }));
      }
      if (c.kind === "sets") {
        // Only sets not logged yet are removed (from the end) or added.
        while (e.sets.length > c.sets! && !e.sets.at(-1)!.done) e.sets.pop();
        while (e.sets.length < c.sets!) e.sets.push({ ...e.sets.at(-1)!, done: false, at: undefined });
      }
    }
    db.adjust = { sig: p.sig, date: session.date, before, doneAtApply: session.exercises.reduce((n, e) => n + doneSets(e).length, 0), changes: p.changes };
    return { ok: true, message: `Changed ${p.changes.length} thing${p.changes.length === 1 ? "" : "s"} in today's workout` };
  });
}

function undoAdjustment() {
  return updateDB((db) => {
    const a = db.adjust;
    const session = todaysSession(db);
    if (!a || !session || a.date !== session.date || session.status === "done") throw new Error("Nothing to undo");
    const loggedNow = session.exercises.reduce((n, e) => n + doneSets(e).length, 0);
    if (loggedNow !== a.doneAtApply) throw new Error("Sets were logged after the change, so it can't be undone");
    session.exercises = a.before;
    delete db.adjust;
    return { ok: true, message: "Back to the workout as it was" };
  });
}

/** Today's workout as the model sees it for a mid-workout change (lift names and set counts, no weights). */
export function workoutContext(): string {
  const plan = getTodayPlan();
  if (!plan.exercises.length || plan.status === "done") return "There is no open workout today.";
  const left = plan.exercises.reduce((m, e) => m + (e.totalSets - e.doneSets) * setMin(e.restSec), 0);
  return `Workout in progress: ${plan.day}. Lifts in order, sets logged/planned: ${plan.exercises
    .map((e) => `${e.name} ${e.doneSets}/${e.totalSets}${e.doneSets === e.totalSets ? " (finished)" : e.doneSets ? " (started)" : ""} [${e.equipment}; ${e.muscles}]`)
    .join("; ")}. About ${Math.round(left)} min of work left. Logged sets never change; started lifts can only lose sets they haven't done.`;
}

// ── next_session_advice (query), apply_advice (mutation) ──

function nextSessionAdvice() {
  const db = loadDB();
  const today = todaysSession(db);
  const s = today?.status === "done" ? today : finishedSessions(db).at(-1);
  if (!s) return { found: false, screenTitle: "Nothing to plan yet", subtitle: "Finish a workout first", day: "", lifts: [], stats: {}, applied: false, appliedLabel: "" };
  const day = sessionDay(s);
  // A loaded lift logged at 0 kg was never really weighed in: no advice for it.
  const lifts = s.exercises
    .filter((e) => doneSets(e).length && (!isLoaded(e.exerciseId) || doneSets(e).some((x) => x.kg > 0)))
    .map((e) => {
      const sets = doneSets(e);
      const planned = day.exercises.find((p) => p.exerciseId === e.exerciseId);
      const reps = planned?.reps ?? Math.max(...sets.map((x) => x.reps));
      const step = planned?.step ?? liftDefaults(e.exerciseId, reps).step;
      const top = Math.max(...sets.map((x) => x.kg));
      const short = sets.filter((x) => x.reps < reps).length;
      const allSets = sets.length >= (planned?.sets ?? sets.length);
      const prev = lastPerformance(db, e.exerciseId, s.date);
      const prevTop = prev ? Math.max(...prev.sets.map((x) => x.kg)) : null;
      const prevShort = prev ? prev.sets.some((x) => x.reps < reps) : false;
      let action: "add" | "repeat" | "deload";
      let kg = top;
      let reason: string;
      if (!short && allSets) {
        action = "add";
        // The step lands on a round number in the lifter's unit (5 lb, not 5.5 lb).
        kg = snapKg(top + stepKgForUnit(step));
        reason = `All ${sets.length} sets hit ${reps} reps`;
      } else if (top > 0 && short && prevTop === top && prevShort && !prev?.session.deload) {
        action = "deload";
        const grid = step || 2.5;
        kg = currentUnit() === "kg" ? Math.round((top * 0.9) / grid) * grid : snapKg(top * 0.9);
        reason = `Reps missed at ${fmtKg(top)} kg two sessions running`;
      } else {
        action = "repeat";
        reason = short ? `${short} of ${sets.length} sets short of ${reps} reps` : `${sets.length} of ${planned?.sets} sets done`;
      }
      const bodyweight = kg <= 0;
      return {
        id: e.exerciseId,
        name: getExercise(e.exerciseId).name,
        action,
        actionLabel: action === "add" ? (step > 0 ? `+${fmtKg(stepInUnit(step))} ${currentUnit()}` : "+1 rep") : action === "deload" ? "Deload" : "Repeat",
        today: sets.map(fmtSet).join(", "),
        target: `${planned?.sets ?? sets.length} × ${reps}`,
        nextKg: kg,
        nextLabel: bodyweight ? `BW × ${reps + (action === "add" && step === 0 ? 1 : 0)}` : `${fmtKg(kg)} kg × ${reps}`,
        reason,
      };
    });
  const count = (a: string) => lifts.filter((l) => l.action === a).length;
  const applied = !!lifts.length && lifts.every((l) => db.targets?.[l.id]?.date === s.date && db.targets[l.id].kg === l.nextKg);
  return {
    found: true,
    screenTitle: `Next ${day.name}`,
    subtitle: `From ${weekdayName(s.date)}'s ${day.name} (${relativeDay(s.date, todayIso()).toLowerCase()})`,
    day: day.name,
    sessionDate: s.date,
    lifts,
    stats: {
      add: { label: "Add weight", value: count("add"), hint: "Every set hit its reps", tone: count("add") ? "accent" : "default" },
      repeat: { label: "Repeat", value: count("repeat"), hint: "Finish all reps first" },
      deload: { label: "Deload", value: count("deload"), hint: "Reps missed twice in a row", tone: count("deload") ? "warn" : "default" },
    },
    applied,
    appliedLabel: applied ? `Set: your next ${day.name} starts from these weights` : "",
  };
}

function applyAdvice() {
  const a = nextSessionAdvice();
  if (!a.found || !a.lifts.length) throw new Error("Finish a workout first");
  return updateDB((db) => {
    db.targets = db.targets ?? {};
    for (const l of a.lifts) db.targets[l.id] = { kg: l.nextKg, action: l.action, date: a.sessionDate! };
    return { ok: true, message: `Next ${a.day}: ${a.lifts.length} lifts set` };
  });
}

const wrap =
  <T,>(fn: (args: Args) => T) =>
  async (args: Record<string, unknown>) =>
    fn(args ?? {});

export const toolProvider = withUnits({
  get_today_plan: wrap(getTodayPlan),
  list_recent_sessions: wrap(listRecentSessions),
  exercise_history: wrap(exerciseHistory),
  personal_records: wrap(personalRecords),
  weekly_volume: wrap(weeklyVolume),
  search_exercises: wrap(searchExercises),
  exercise_info: wrap(exerciseInfo),
  swap_options: wrap(swapOptions),
  workout_summary: wrap(workoutSummary),
  session_detail: wrap(sessionDetail),
  form_guide: wrap(formGuide),
  log_set: wrap(logSet),
  swap_exercise: wrap(swapExercise),
  finish_workout: wrap(finishWorkout),
  program_draft: wrap(programDraft),
  edit_program: wrap(editProgram),
  save_program: wrap(saveProgram),
  plan_adjustment: wrap(planAdjustment),
  apply_adjustment: wrap(applyAdjustment),
  undo_adjustment: wrap(undoAdjustment),
  next_session_advice: wrap(nextSessionAdvice),
  apply_advice: wrap(applyAdvice),
});
