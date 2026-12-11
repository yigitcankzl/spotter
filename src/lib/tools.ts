// Client-side tools for OpenUI Query()/Mutation(). Every number a screen shows comes from here.

import { CATALOG, MUSCLE_GROUPS, getExercise, resolveExercise } from "./catalog";
import { addDays, daysBetween, isoDate, mondayOf, parseDate, relativeDay, shortDate, weekdayName } from "./dates";
import { PROGRAM, PROGRAM_EXERCISE_IDS, PROGRAM_NAME, type ProgramDay } from "./program";
import { emitSetLogged, loadDB, updateDB } from "./store";
import type { DB, LoggedSet, Session, SessionExercise } from "./types";
import { FORM_GUIDES, FORM_SOURCE } from "./form-guides";
// Import, units: imported sessions name their own day; weights leave the tools in the lifter's unit.
import { loggedDay } from "./import/apply";
import { currentUnit, localizeResult, snapKg, stepInUnit, stepKgForUnit, withUnits } from "./units";

type Args = Record<string, unknown>;

const r1 = (n: number) => Math.round(n * 10) / 10;
const roundHalf = (n: number) => Math.round(n * 2) / 2;
export const e1rm = (kg: number, reps: number) => (reps <= 1 ? kg : roundHalf(kg * (1 + reps / 30)));
const fmtKg = (kg: number) => (Number.isInteger(kg) ? String(kg) : kg.toFixed(1).replace(/\.0$/, ""));
const fmtSet = (s: { kg: number; reps: number }) => (s.kg > 0 ? `${fmtKg(s.kg)} × ${s.reps}` : `BW × ${s.reps}`);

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

function dayByKey(key: string): ProgramDay {
  return PROGRAM.find((d) => d.key === key) ?? loggedDay(key) ?? PROGRAM[0];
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

/** The overload suggestion, on the lifter's plate grid (whole 5 lb in lb). */
function suggestLoad(...args: Parameters<typeof suggestLoadKg>) {
  const s = suggestLoadKg(...args);
  return { ...s, kg: snapKg(s.kg) };
}

/** Progressive overload: add the step if every set hit the target last time (ignoring deloads). */
function suggestLoadKg(db: DB, exerciseId: string, dayKey: string, reps: number, step: number, beforeIso: string) {
  const sameDay = db.sessions
    .filter((s) => s.date < beforeIso && s.dayKey === dayKey && !s.deload)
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
  const any = lastPerformance(db, exerciseId, beforeIso);
  if (any) return { kg: Math.max(...any.sets.map((x) => x.kg)), note: "Based on your last session" };
  return { kg: 0, note: "New exercise: pick a weight you can do for the reps" };
}

function nextDay(db: DB): ProgramDay {
  const last = finishedSessions(db).filter((s) => s.date < todayIso()).at(-1);
  if (!last) return PROGRAM[0];
  const i = PROGRAM.findIndex((d) => d.key === last.dayKey);
  return PROGRAM[(i + 1) % PROGRAM.length];
}

function plannedSession(db: DB, day: ProgramDay, date: string): Session {
  return {
    id: `${date}-${day.key}`,
    date,
    dayKey: day.key,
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
  if (existing) return existing;
  const session = plannedSession(db, nextDay(db), todayIso());
  db.sessions.push(session);
  return session;
}

// ── get_today_plan ──

function getTodayPlan(args: Args = {}) {
  const db = loadDB();
  const t = todayIso();
  const existing = todaysSession(db);
  const day = existing ? dayByKey(existing.dayKey) : nextDay(db);
  const session = existing ?? plannedSession(db, day, t);
  const lastSameDay = finishedSessions(db).filter((s) => s.dayKey === day.key && s.date < t).at(-1);

  const exercises = session.exercises.map((ex) => {
    const info = getExercise(ex.exerciseId);
    const planned = day.exercises.find((p) => p.exerciseId === ex.exerciseId);
    const reps = planned?.reps ?? ex.sets[0]?.reps ?? 10;
    const prev = lastPerformance(db, ex.exerciseId, t, day.key) ?? lastPerformance(db, ex.exerciseId, t);
    const hint = suggestLoad(db, ex.exerciseId, day.key, reps, planned?.step ?? 2.5, t);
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
      note: ex.swappedFrom ? `Swapped in for ${getExercise(ex.swappedFrom).name}` : hint.note,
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
    program: PROGRAM_NAME,
    status: existing ? (existing.status === "done" ? "done" : done > 0 ? "in progress" : "ready") : "ready",
    scheduledToday: scheduled,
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
  const exercise = resolveExercise(str(set.exercise), PROGRAM_EXERCISE_IDS);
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

  const day = dayByKey(todaysSession(loadDB())?.dayKey ?? "");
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
  const from = resolveExercise(str(a.from), PROGRAM_EXERCISE_IDS);
  const to = resolveExercise(str(a.to));
  if (!from || !to) throw new Error("swap_exercise needs {from, to} exercise names");
  return updateDB((db) => {
    const session = ensureActiveSession(db);
    const ex = session.exercises.find((e) => e.exerciseId === from.id);
    if (!ex) throw new Error(`${from.name} is not in today's workout`);
    if (from.id === to.id) return { ok: true, message: `${to.name} is already in today's workout` };
    if (ex.sets.some((s) => s.done)) throw new Error(`You already logged sets of ${from.name}`);
    const prev = lastPerformance(db, to.id, session.date);
    const kg = prev ? Math.max(...prev.sets.map((s) => s.kg)) : 0;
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
  const exercise = resolveExercise(str(args.exercise), PROGRAM_EXERCISE_IDS);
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
      day: dayByKey(s.dayKey).name,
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
      label: s ? dayByKey(s.dayKey).name : "",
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
    sessionsLabel: `${thisWeek.filter((s) => s.exercises.some((e) => doneSets(e).length)).length} of ${PROGRAM.length}`,
    plannedSessions: PROGRAM.length,
    // Ready-made Stats: each hint describes its own value.
    stats: {
      sessions: { label: "Workouts", value: `${thisWeek.filter((s) => s.exercises.some((e) => doneSets(e).length)).length} of ${PROGRAM.length}`, hint: "Planned" },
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
        day: dayByKey(s.dayKey).name,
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
        day: dayByKey(s.dayKey).name,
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

function searchExercises(args: Args) {
  const q = str(args.query).toLowerCase().trim();
  const muscle = str(args.muscle).toLowerCase().trim();
  const equipment = str(args.equipment).toLowerCase().trim();
  // One pattern or several ("squat, lunge" or an array).
  const exclude = (Array.isArray(args.exclude_pattern) ? args.exclude_pattern.map(String) : str(args.exclude_pattern).split(/[,|]/))
    .map((x) => x.toLowerCase().trim())
    .filter(Boolean);
  const limit = Math.min(20, Math.max(1, num(args.limit, 6)));
  const words = q.split(/\s+/).filter(Boolean);
  const results = CATALOG.filter((e) => {
    if (muscle && ![...e.primary].some((m) => m.toLowerCase() === muscle || (muscle === "back" && (m === "Lats" || m === "Traps")))) return false;
    if (equipment && !e.equipment.some((x) => x.toLowerCase().includes(equipment))) return false;
    if (exclude.some((x) => (e.pattern ?? "").toLowerCase().includes(x))) return false;
    if (words.length) {
      const hay = `${e.name} ${e.primary.join(" ")} ${e.equipment.join(" ")} ${e.pattern ?? ""}`.toLowerCase();
      return words.every((w) => hay.includes(w.replace(/s$/, "")));
    }
    return true;
  })
    .sort((a, b) => Number(PROGRAM_EXERCISE_IDS.includes(b.id)) - Number(PROGRAM_EXERCISE_IDS.includes(a.id)))
    .slice(0, limit)
    .map((e) => ({
      id: e.id,
      name: e.name,
      muscles: e.primary.join(" · "),
      secondary: e.secondary.join(" · "),
      equipment: e.equipment.join(", "),
      pattern: e.pattern ?? "",
      inProgram: PROGRAM_EXERCISE_IDS.includes(e.id),
    }));
  const muscleName = MUSCLE_GROUPS.find((m) => m.toLowerCase() === muscle) ?? (muscle === "back" ? "Back" : "");
  const plural = (x: string) => (x.endsWith("s") ? x : `${x}s`);
  const without = exclude.map(plural);
  const screenTitle = without.length
    ? `${muscleName || "Lifts"} without ${without.length > 1 ? `${without.slice(0, -1).join(", ")} or ${without.at(-1)}` : without[0]}`
    : muscleName
      ? `${muscleName} exercises`
      : q
        ? `Exercises: ${q}`
        : "Exercises";
  return { results, count: results.length, screenTitle };
}

function exerciseInfo(args: Args) {
  const e = resolveExercise(str(args.exercise), PROGRAM_EXERCISE_IDS);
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
    inProgram: PROGRAM_EXERCISE_IDS.includes(e.id),
    lastDone: last ? `${relativeDay(last.session.date, todayIso())}: ${last.sets.map(fmtSet).join(", ")}` : "Not in your log yet",
    bestE1rm: bestE1rm(db, e.id) || null,
    source: `wger exercise #${e.wger.id}${e.wger.author ? ` by ${e.wger.author}` : ""}, CC-BY-SA 4.0`,
    sourceUrl: `https://wger.de/en/exercise/${e.wger.id}/view/`,
  };
}

// ── swap_options ──

/** Catalog alternatives that train the same primary muscles, best matches first. */
function alternativesFor(exerciseId: string, excludeIds: string[], limit: number) {
  const from = getExercise(exerciseId);
  const sameMuscles = (e: (typeof CATALOG)[number]) => e.primary.some((m) => from.primary.includes(m));
  return CATALOG.filter((e) => e.id !== from.id && !excludeIds.includes(e.id) && sameMuscles(e))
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
  const plan = todaysSession(db) ?? plannedSession(db, nextDay(db), todayIso());
  const ids = plan.exercises.map((e) => e.exerciseId);
  const from = resolveExercise(str(args.exercise), ids);
  if (!from) return { found: false, from: { name: str(args.exercise) }, options: [], subtitle: "" };
  const inToday = plan.exercises.find((e) => e.exerciseId === from.id);
  const options = alternativesFor(from.id, ids, Math.min(8, Math.max(2, num(args.limit, 5))));
  return {
    found: true,
    from: { name: from.name, muscles: from.primary.join(" · "), equipment: from.equipment.join(", ") },
    inToday: !!inToday,
    canSwap: !!inToday && !inToday.sets.some((s) => s.done),
    status: !inToday ? `${from.name} is not in today's workout` : inToday.sets.some((s) => s.done) ? `Sets of ${from.name} are already logged` : "",
    screenTitle: `Swap ${from.name}`,
    subtitle: `Alternatives for ${from.name} · ${from.primary.join(" · ")}`,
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
  const day = dayByKey(session.dayKey);
  const prev = finishedSessions(db).filter((s) => s.dayKey === session.dayKey && s.date < t).at(-1);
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
    const p = prev?.exercises.find((x) => x.exerciseId === e.exerciseId);
    const today = doneSets(e);
    const best = (xs: LoggedSet[]) => xs.reduce((a, b) => (e1rm(b.kg, b.reps) > e1rm(a.kg, a.reps) ? b : a));
    const diff = p && doneSets(p).length ? r1(e1rm(best(today).kg, best(today).reps) - e1rm(best(doneSets(p)).kg, best(doneSets(p)).reps)) : null;
    return {
      name: getExercise(e.exerciseId).name,
      today: today.map(fmtSet).join(", "),
      last: p && doneSets(p).length ? doneSets(p).map(fmtSet).join(", ") : "–",
      change: diff === null ? "New" : diff === 0 ? "Same" : `${diff > 0 ? "+" : ""}${fmtKg(diff)} kg e1RM`,
      trend: diff === null ? "new" : diff > 0 ? "up" : diff < 0 ? "down" : "flat",
    };
  });
  const minutes = Math.max(1, Math.round(((session.finishedAt ? Date.parse(session.finishedAt) : Date.now()) - Date.parse(session.startedAt)) / 60000));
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
    compareLabel: prevVolume ? (pct === 0 ? `Same as last ${day.name}` : `${pct > 0 ? "+" : ""}${pct}% vs last ${day.name}`) : `First ${day.name}`,
    minutes,
    minutesLabel: `${minutes} min`,
    prs,
    prCount: prs.length,
    prLabel: prs.length ? `${prs.length} new PR${prs.length > 1 ? "s" : ""}` : "No PRs today",
    stats: {
      sets: { label: "Sets", value: `${sets} sets`, hint: day.name },
      volume: { label: "Lifted", value: `${volume.toLocaleString("en-US")} kg`, hint: prevVolume ? (pct === 0 ? `Same as last ${day.name}` : `${pct > 0 ? "+" : ""}${pct}% vs last ${day.name}`) : `First ${day.name}`, tone: "accent" },
      prs: { label: "PRs today", value: prs.length, hint: prs.length ? "Best e1RM beaten" : "None today", tone: prs.length ? "pr" : "default" },
      minutes: { label: "Time", value: `${minutes} min`, hint: session.status === "done" ? "Start to save" : "Since the first set" },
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
  const day = dayByKey(s.dayKey);
  const prev = list.slice(ago + 1).find((x) => x.dayKey === s.dayKey);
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
  const e = resolveExercise(str(args.exercise), PROGRAM_EXERCISE_IDS);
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
});

/** Small summary for the home screen (no model involved). */
export function homeSummary() {
  const plan = getTodayPlan();
  const week = weeklyVolume({});
  const recs = personalRecords({ limit: 30 });
  const records = recs.records.filter((r) => r.recent).slice(0, 3);
  const last = sessionDetail({ ago: 0 });
  return { plan, week, records, recentCount: recs.recentCount, last };
}
