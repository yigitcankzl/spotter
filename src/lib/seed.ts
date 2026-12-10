// Generates ~8 weeks of realistic history for one demo lifter, relative to today.
// Deterministic (seeded PRNG) so a Reset always gives the same story:
//  - steady progressive overload with small noise and the odd missed rep
//  - a bench stall in weeks 5-6
//  - a missed week of squats (Lower A skipped in week 4)
//  - a deload two weeks ago
//  - a bench PR at the start of this week

import { PROGRAM, type ProgramDay } from "./program";
import type { DB, Session, LoggedSet } from "./types";
import { addDays, isoDate, mondayOf } from "./dates";

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// [start kg, end kg] over the 8 weeks. 0 = bodyweight only.
const RANGE: Record<string, [number, number]> = {
  "barbell-row": [70, 80],
  "overhead-press": [45, 50],
  "lat-pulldown": [60, 67.5],
  "lateral-raise": [10, 12],
  "ez-bar-curl": [30, 35],
  "back-squat": [110, 125],
  "romanian-deadlift": [100, 115],
  "leg-press": [180, 220],
  "lying-leg-curl": [40, 47.5],
  "standing-calf-raise": [80, 95],
  "hanging-leg-raise": [0, 0],
  "pull-up": [0, 10],
  "incline-dumbbell-press": [28, 32],
  "seated-cable-row": [65, 75],
  "rope-pushdown": [25, 30],
  "face-pull": [20, 25],
  deadlift: [150, 170],
  "front-squat": [80, 90],
  "bulgarian-split-squat": [20, 26],
  "seated-leg-curl": [45, 52.5],
  "hip-thrust": [120, 145],
  "cable-crunch": [40, 50],
};

// Hand-written bench so the story reads clearly: climb, stall, deload, PR.
const BENCH_HEAVY = [80, 82.5, 82.5, 85, 85, 87.5, 57.5, 87.5, 90];
const BENCH_VOLUME = [72.5, 75, 75, 77.5, 77.5, 80, 52.5, 80, 82.5];

const DUMBBELL = new Set(["lateral-raise", "incline-dumbbell-press", "bulgarian-split-squat"]);

function roundLoad(id: string, kg: number) {
  const step = DUMBBELL.has(id) ? 2 : 2.5;
  return Math.max(0, Math.round(kg / step) * step);
}

const WEEKS = 8; // full weeks before the current one
const DELOAD = 6; // week index (0 = oldest)
const MISSED_SQUAT_WEEK = 3;

export function buildSeed(today = new Date()): DB {
  const rand = mulberry32(20261210);
  const sessions: Session[] = [];
  const thisMonday = mondayOf(today);
  const todayIso = isoDate(today);

  for (let i = 0; i <= WEEKS; i++) {
    const monday = addDays(thisMonday, (i - WEEKS) * 7);
    for (const day of PROGRAM) {
      const date = addDays(monday, day.weekday);
      if (isoDate(date) >= todayIso) continue;
      if (i === MISSED_SQUAT_WEEK && day.key === "lower-a") continue;
      sessions.push(buildSession(day, i, date, rand));
    }
  }

  return {
    version: 1,
    demo: true,
    lifter: { name: "Alex", unit: "kg" },
    seededOn: todayIso,
    sessions,
  };
}

function buildSession(day: ProgramDay, week: number, date: Date, rand: () => number): Session {
  const deload = week === DELOAD;
  const start = new Date(date);
  start.setHours(18, 10 + Math.floor(rand() * 30), 0, 0);
  let clock = start.getTime();

  const exercises = day.exercises.map((plan) => {
    let kg: number;
    if (plan.exerciseId === "bench-press") {
      kg = (day.key === "upper-a" ? BENCH_HEAVY : BENCH_VOLUME)[week];
    } else {
      const [a, b] = RANGE[plan.exerciseId] ?? [20, 25];
      const t = Math.min(week, WEEKS) / WEEKS;
      kg = a + (b - a) * t + (rand() - 0.5) * (b - a) * 0.08;
      if (deload) kg *= 0.65;
      kg = roundLoad(plan.exerciseId, kg);
    }
    const setCount = deload ? Math.max(2, plan.sets - 1) : plan.sets;
    const sets: LoggedSet[] = [];
    for (let s = 0; s < setCount; s++) {
      let reps = plan.reps;
      const heavy = plan.reps <= 6;
      // Fatigue: later sets on heavy lifts sometimes come up a rep short.
      if (!deload && s >= setCount - 2 && rand() < (heavy ? 0.3 : 0.18)) reps -= 1;
      if (!deload && s === 0 && rand() < 0.12 && plan.exerciseId !== "bench-press") reps += 1;
      // The bench stall: week 5 heavy day missed reps at 87.5.
      if (plan.exerciseId === "bench-press" && day.key === "upper-a" && week === 5 && s >= 2) {
        reps = s === 2 ? 4 : 3;
      }
      if (plan.exerciseId === "hanging-leg-raise") reps = Math.min(15, 10 + Math.floor(week / 3) + (rand() < 0.3 ? -1 : 0));
      clock += (plan.restSec + 30 + rand() * 40) * 1000;
      sets.push({ kg, reps, done: true, at: new Date(clock).toISOString() });
    }
    return { exerciseId: plan.exerciseId, sets };
  });

  return {
    id: `${isoDate(date)}-${day.key}`,
    date: isoDate(date),
    dayKey: day.key,
    status: "done",
    deload,
    startedAt: start.toISOString(),
    finishedAt: new Date(clock).toISOString(),
    exercises,
  };
}
