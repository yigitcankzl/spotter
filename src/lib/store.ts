// Browser-only training log, kept in localStorage.

import { isoDate } from "./dates";
import { buildSeed } from "./seed";
import type { DB } from "./types";

const KEY = "spotter.db.v1";
type Listener = () => void;
const listeners = new Set<Listener>();
let cache: DB | null = null;

export function loadDB(): DB {
  if (cache) return cache;
  if (typeof window === "undefined") return buildSeed();
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DB;
      if (parsed?.version === 1 && Array.isArray(parsed.sessions)) {
        cache = parsed;
        // Demo history is generated relative to the day it was seeded; regenerate it on a later day
        // so "yesterday" and "this week" stay true. The lifter's own program and draft are kept.
        if (parsed.demo && parsed.seededOn < isoDate(new Date())) {
          cache = { ...buildSeed(), program: parsed.program, draft: parsed.draft };
          persist();
        }
        return cache;
      }
    }
  } catch {
    // corrupt or blocked storage: fall through to a fresh seed
  }
  cache = buildSeed();
  persist();
  return cache;
}

let storageFailed = false;

/** True once a write to localStorage failed: the app shows a warning instead of claiming it saved. */
export const storageProblem = () => storageFailed;

/** Storage full or blocked: keep working in memory, and tell the lifter it will not survive a reload. */
export function reportStorageError() {
  if (storageFailed) return;
  storageFailed = true;
  listeners.forEach((l) => l());
}

function persist() {
  if (typeof window === "undefined" || !cache) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    reportStorageError();
  }
}

/** Apply a change to the log, save it, and notify subscribers. */
export function updateDB<T>(fn: (db: DB) => T): T {
  const db = loadDB();
  const out = fn(db);
  persist();
  listeners.forEach((l) => l());
  return out;
}

export function resetDemo() {
  cache = buildSeed();
  persist();
  listeners.forEach((l) => l());
}

/** Empty log for a real lifter: no demo history. */
export function startFresh() {
  cache = { version: 1, demo: false, lifter: { name: "", unit: "kg" }, seededOn: isoDate(new Date()), sessions: [], program: null };
  persist();
  listeners.forEach((l) => l());
}

export function subscribe(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// ── Set events: the rest timer listens to these ──

export interface SetLoggedEvent {
  exercise: string;
  restSec: number;
  done: boolean;
  at: number;
}

export function emitSetLogged(detail: SetLoggedEvent) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<SetLoggedEvent>("spotter:set", { detail }));
}
