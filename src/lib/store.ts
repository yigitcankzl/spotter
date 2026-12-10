// Browser-only training log, kept in localStorage.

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
        return parsed;
      }
    }
  } catch {
    // corrupt or blocked storage: fall through to a fresh seed
  }
  cache = buildSeed();
  persist();
  return cache;
}

function persist() {
  if (typeof window === "undefined" || !cache) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // storage full or blocked: keep the in-memory copy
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
  cache = { version: 1, demo: false, lifter: { name: "", unit: "kg" }, seededOn: new Date().toISOString().slice(0, 10), sessions: [] };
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
