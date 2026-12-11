// Programs: the demo lifter's 4-day upper/lower split, or the lifter's own (built on the program screen).

import type { DB, Program, ProgramDay } from "./types";

export type { PlannedExercise, ProgramDay } from "./types";

export const PROGRAM_NAME = "Upper / Lower, 4 days";

export const PROGRAM: ProgramDay[] = [
  {
    key: "upper-a",
    name: "Upper A",
    focus: "Heavy bench, rows",
    weekday: 0,
    exercises: [
      { exerciseId: "bench-press", sets: 4, reps: 5, restSec: 180, step: 2.5 },
      { exerciseId: "barbell-row", sets: 4, reps: 6, restSec: 150, step: 2.5 },
      { exerciseId: "overhead-press", sets: 3, reps: 8, restSec: 120, step: 2.5 },
      { exerciseId: "lat-pulldown", sets: 3, reps: 10, restSec: 90, step: 2.5 },
      { exerciseId: "lateral-raise", sets: 3, reps: 15, restSec: 60, step: 1 },
      { exerciseId: "ez-bar-curl", sets: 3, reps: 10, restSec: 60, step: 2.5 },
    ],
  },
  {
    key: "lower-a",
    name: "Lower A",
    focus: "Squat, hinge",
    weekday: 1,
    exercises: [
      { exerciseId: "back-squat", sets: 4, reps: 5, restSec: 180, step: 5 },
      { exerciseId: "romanian-deadlift", sets: 3, reps: 8, restSec: 150, step: 5 },
      { exerciseId: "leg-press", sets: 3, reps: 10, restSec: 120, step: 10 },
      { exerciseId: "lying-leg-curl", sets: 3, reps: 12, restSec: 90, step: 2.5 },
      { exerciseId: "standing-calf-raise", sets: 4, reps: 12, restSec: 60, step: 5 },
      { exerciseId: "hanging-leg-raise", sets: 3, reps: 12, restSec: 60, step: 0 },
    ],
  },
  {
    key: "upper-b",
    name: "Upper B",
    focus: "Bench volume, pull-ups",
    weekday: 3,
    exercises: [
      { exerciseId: "bench-press", sets: 3, reps: 8, restSec: 150, step: 2.5 },
      { exerciseId: "pull-up", sets: 4, reps: 8, restSec: 120, step: 2.5 },
      { exerciseId: "incline-dumbbell-press", sets: 3, reps: 10, restSec: 90, step: 2 },
      { exerciseId: "seated-cable-row", sets: 3, reps: 10, restSec: 90, step: 2.5 },
      { exerciseId: "rope-pushdown", sets: 3, reps: 12, restSec: 60, step: 2.5 },
      { exerciseId: "face-pull", sets: 3, reps: 15, restSec: 60, step: 2.5 },
    ],
  },
  {
    key: "lower-b",
    name: "Lower B",
    focus: "Deadlift, single-leg",
    weekday: 4,
    exercises: [
      { exerciseId: "deadlift", sets: 3, reps: 5, restSec: 180, step: 5 },
      { exerciseId: "front-squat", sets: 3, reps: 6, restSec: 150, step: 2.5 },
      { exerciseId: "bulgarian-split-squat", sets: 3, reps: 8, restSec: 90, step: 2 },
      { exerciseId: "seated-leg-curl", sets: 3, reps: 12, restSec: 90, step: 2.5 },
      { exerciseId: "hip-thrust", sets: 3, reps: 10, restSec: 90, step: 5 },
      { exerciseId: "cable-crunch", sets: 3, reps: 15, restSec: 60, step: 2.5 },
    ],
  },
];

export const PROGRAM_EXERCISE_IDS = [
  ...new Set(PROGRAM.flatMap((d) => d.exercises.map((e) => e.exerciseId))),
];

export const DEMO_PROGRAM: Program = { id: "demo", name: PROGRAM_NAME, days: PROGRAM };

/** The program that drives today's plan: the lifter's own, the demo one, or none on a fresh log. */
export function activeProgram(db: DB): Program | null {
  if (db.program) return db.program;
  return db.program === null ? null : DEMO_PROGRAM;
}

export function programExerciseIds(db: DB): string[] {
  return [...new Set((activeProgram(db)?.days ?? PROGRAM).flatMap((d) => d.exercises.map((e) => e.exerciseId)))];
}

/** Training days spread over the week for a program with n days (Monday = 0). */
export function spreadWeekdays(n: number): number[] {
  const table: Record<number, number[]> = { 1: [0], 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 4, 5], 6: [0, 1, 2, 3, 4, 5] };
  return table[n] ?? Array.from({ length: n }, (_, i) => i % 7);
}
