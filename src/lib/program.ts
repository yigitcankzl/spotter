// The demo lifter's program: a 4-day upper/lower split.

export interface PlannedExercise {
  exerciseId: string;
  sets: number;
  reps: number;
  restSec: number;
  /** kg added when every set hit the target reps last time */
  step: number;
}

export interface ProgramDay {
  key: string;
  name: string;
  focus: string;
  /** Monday = 0 */
  weekday: number;
  exercises: PlannedExercise[];
}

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
