// Lifter settings (unit, bar, plates) and the kg <-> lb boundary.
//
// The log always stores kilograms. Everything that leaves the tools (numbers and labels) is turned
// into the lifter's unit here, and weights coming back in (log_set) are turned back into kg, so the
// model and the screens never convert anything themselves.

import { useSyncExternalStore } from "react";

export type Unit = "kg" | "lb";

export interface Settings {
  unit: Unit;
  /** bar weight, in each unit */
  bar: Record<Unit, number>;
  /** plate sizes you have (pairs), in each unit */
  plates: Record<Unit, number[]>;
}

export const LB_PER_KG = 2.20462262185;

export const PLATE_SETS: Record<Unit, number[]> = {
  kg: [25, 20, 15, 10, 5, 2.5, 1.25],
  lb: [45, 35, 25, 10, 5, 2.5],
};
export const BAR_CHOICES: Record<Unit, number[]> = {
  kg: [20, 15, 10],
  lb: [45, 35, 25],
};

export const DEFAULT_SETTINGS: Settings = {
  unit: "kg",
  bar: { kg: 20, lb: 45 },
  plates: { kg: [...PLATE_SETS.kg], lb: [...PLATE_SETS.lb] },
};

const KEY = "spotter.settings.v1";
const listeners = new Set<() => void>();
let cache: Settings | null = null;

export function getSettings(): Settings {
  if (cache) return cache;
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Partial<Settings> | null;
    cache = {
      unit: raw?.unit === "lb" ? "lb" : "kg",
      bar: { ...DEFAULT_SETTINGS.bar, ...(raw?.bar ?? {}) },
      plates: { ...DEFAULT_SETTINGS.plates, ...(raw?.plates ?? {}) },
    };
  } catch {
    cache = { ...DEFAULT_SETTINGS };
  }
  return cache;
}

export function setSettings(patch: Partial<Settings>) {
  cache = { ...getSettings(), ...patch };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // storage blocked: keep the in-memory copy
  }
  listeners.forEach((l) => l());
}

export function subscribeSettings(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribeSettings, getSettings, () => DEFAULT_SETTINGS);
}

export const currentUnit = (): Unit => getSettings().unit;

// ── Conversions ──

/** kg -> the lifter's unit. lb is rounded to 0.5 lb, so 225 lb logged comes back as 225, not 225.1. */
export function toUnit(kg: number, unit: Unit = currentUnit()): number {
  if (unit === "kg") return Math.round(kg * 100) / 100;
  return Math.round(kg * LB_PER_KG * 2) / 2;
}

/** A weight typed in `unit` -> kg (kept unrounded, so it converts back exactly). */
export function toKg(value: number, unit: Unit = currentUnit()): number {
  return unit === "kg" ? value : value / LB_PER_KG;
}

export const fmtNum = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, ""));

/** "82.5 kg" or "182 lb". */
export function fmtWeight(kg: number, unit: Unit = currentUnit()) {
  return `${fmtNum(toUnit(kg, unit))} ${unit}`;
}

/** The program's kg step in plate-friendly lb: 2.5 kg -> 5 lb, 5 kg -> 10 lb. */
export function lbStep(stepKg: number) {
  if (stepKg <= 0) return 0;
  if (stepKg <= 1.25) return 2.5;
  if (stepKg <= 2.5) return 5;
  if (stepKg <= 5) return 10;
  return 20;
}

/** The overload step in the lifter's unit (what the ± stepper adds). */
export const stepInUnit = (stepKg: number, unit: Unit = currentUnit()) => (unit === "kg" ? stepKg : lbStep(stepKg));

/** The overload step in kg, chosen so it lands on a round number in the lifter's unit. */
export const stepKgForUnit = (stepKg: number, unit: Unit = currentUnit()) => (unit === "kg" ? stepKg : lbStep(stepKg) / LB_PER_KG);

/** A suggested load (kg) moved onto the lifter's plate grid: whole kg steps stay, lb snap to 5 lb. */
export function snapKg(kg: number, unit: Unit = currentUnit()) {
  if (unit === "kg" || kg <= 0) return kg;
  return (Math.round((kg * LB_PER_KG) / 5) * 5) / LB_PER_KG;
}

// ── The tool boundary ──

const WEIGHT_KEYS = new Set(["kg", "suggestedKg", "prevKg", "topKg", "e1rm", "bestE1rm", "changeKg", "nextKg"]);
const VOLUME_KEYS = new Set(["volumeKg", "volume", "lastWeekVolumeKg", "lastWeekToDateVolumeKg"]);
/** keys whose strings hold sets written "82.5 × 5" (weight first, no unit) or "3 × 5 @ 82.5" (sets × reps @ weight) */
const SET_TEXT_KEYS = new Set(["prev", "topSet", "logged", "message", "lastDone", "sets", "today", "last", "top", "topLift", "hint", "startLabel"]);

function localizeText(text: string, key: string, unit: Unit) {
  let out = text.replace(/(\d[\d,]*(?:\.\d+)?) kg\b/g, (_, n: string) => {
    const kg = Number(n.replace(/,/g, ""));
    // Totals ("18,450 kg") become whole numbers; single weights keep the 0.5 lb rounding.
    if (n.includes(",") || kg >= 1000) return `${Math.round(kg * LB_PER_KG).toLocaleString("en-US")} ${unit}`;
    // 653 kg is 1439.5 lb: a total that large reads as a whole number.
    const v = toUnit(kg, unit);
    return v >= 1000 ? `${Math.round(v).toLocaleString("en-US")} ${unit}` : `${fmtNum(v)} ${unit}`;
  });
  if (SET_TEXT_KEYS.has(key))
    out = out
      .replace(/(\d+(?:\.\d+)?) × (\d+)(?!\d| @)/g, (_, w: string, r: string) => `${fmtNum(toUnit(Number(w), unit))} × ${r}`)
      .replace(/ @ (\d+(?:\.\d+)?)/g, (_, w: string) => ` @ ${fmtNum(toUnit(Number(w), unit))}`);
  return out;
}

/** Rewrites a tool result (numbers and labels) from kg into `unit`. A no-op for kg. */
export function localizeResult<T>(value: T, unit: Unit = currentUnit(), key = ""): T {
  if (unit === "kg") return value;
  if (Array.isArray(value)) return value.map((v) => localizeResult(v, unit, key)) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (typeof v === "number" && WEIGHT_KEYS.has(k)) out[k] = toUnit(v, unit);
      else if (typeof v === "number" && VOLUME_KEYS.has(k)) out[k] = Math.round(v * LB_PER_KG);
      else if (typeof v === "number" && k === "step") out[k] = stepInUnit(v, unit);
      else if (k === "unit" && v === "kg") out[k] = unit;
      else out[k] = localizeResult(v, unit, k);
    }
    return out as T;
  }
  if (typeof value === "string") return localizeText(value, key, unit) as T;
  return value;
}

type ToolFn = (args: Record<string, unknown>) => Promise<unknown>;

/** Wraps the tool provider: weights in (log_set) become kg, everything out is in the lifter's unit. */
export function withUnits<T extends Record<string, ToolFn>>(tools: T): T {
  const out = {} as Record<string, ToolFn>;
  for (const [name, fn] of Object.entries(tools)) {
    out[name] = async (args) => {
      const unit = currentUnit();
      let input = args ?? {};
      if (name === "log_set" && unit !== "kg") {
        const set = (input.set ?? input) as Record<string, unknown>;
        if (set && typeof set === "object" && set.kg != null) {
          const kg = toKg(Number(set.kg) || 0, unit);
          input = input.set ? { ...input, set: { ...set, kg } } : { ...set, kg };
        }
      }
      return localizeResult(await fn(input), unit);
    };
  }
  return out as T;
}
