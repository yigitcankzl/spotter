import type { CatalogExercise } from "./catalog";

export interface LoggedSet {
  kg: number;
  reps: number;
  done: boolean;
  /** ISO timestamp when the set was checked */
  at?: string;
}

export interface SessionExercise {
  exerciseId: string;
  sets: LoggedSet[];
  /** set when the exercise replaced another one from the plan */
  swappedFrom?: string;
}

export interface Session {
  id: string;
  date: string; // YYYY-MM-DD, local
  dayKey: string;
  status: "active" | "done";
  /** program day name when the session was planned (the program may change later) */
  dayName?: string;
  deload?: boolean;
  startedAt: string;
  finishedAt?: string;
  exercises: SessionExercise[];
}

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

export interface Program {
  id: string;
  name: string;
  days: ProgramDay[];
  /** what the lifter asked for, shown on the program screen */
  goal?: string;
}

/** A lift edit made on the program screen: swap, remove, add, or change sets / reps. */
export interface ProgramEdit {
  op: "swap" | "remove" | "add" | "sets" | "reps";
  /** day name */
  day: string;
  /** exercise id the edit applies to (not for add) */
  exercise?: string;
  /** exercise name or id for swap / add */
  to?: string;
  value?: number;
}

export interface DB {
  version: 1;
  demo: boolean;
  lifter: { name: string; unit: "kg" };
  seededOn: string;
  sessions: Session[];
  /** the lifter's own program; undefined = the demo program, null = none yet (fresh log) */
  program?: Program | null;
  /** program screen state: edits made by tapping, keyed by program name, and the last draft shown */
  draft?: { name: string; edits: ProgramEdit[]; last: Program | null; carry?: boolean; from?: string };
  /** next-session weights the lifter accepted on the "Next time" screen, per exercise id */
  targets?: Record<string, { kg: number; action: "add" | "repeat" | "deload"; date: string }>;
  /** the last mid-workout change that was applied today, with what it replaced (for Undo) */
  adjust?: { sig: string; date: string; before: SessionExercise[]; doneAtApply: number; changes: AdjustChange[] };
  /** lifts imported from another app that the catalog doesn't have (import/apply.ts) */
  custom?: CatalogExercise[];
}

/** One line of a mid-workout change, as shown on the AdjustCard. */
export interface AdjustChange {
  kind: "drop" | "swap" | "sets";
  /** exercise id the change applies to, and the new one for a swap */
  id: string;
  to?: string;
  sets?: number;
  label: string;
  detail: string;
}
