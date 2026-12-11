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
  deload?: boolean;
  startedAt: string;
  finishedAt?: string;
  exercises: SessionExercise[];
}

export interface DB {
  version: 1;
  demo: boolean;
  lifter: { name: string; unit: "kg" };
  seededOn: string;
  sessions: Session[];
  /** lifts imported from another app that the catalog doesn't have (import/apply.ts) */
  custom?: CatalogExercise[];
}
