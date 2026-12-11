// Plate math: which plates go on each side of the bar for a target weight.
// All numbers here are in one unit (the lifter's), never mixed.

import { fmtNum, type Unit } from "./units";

export interface PlatePlan {
  unit: Unit;
  target: number;
  bar: number;
  /** plates for ONE side, heaviest first */
  perSide: number[];
  /** what the bar actually weighs with these plates */
  loaded: number;
  /** target - loaded (left over when the plates can't make the exact weight) */
  short: number;
  /** "20 kg bar + 20 + 10 + 2.5 each side" */
  label: string;
  /** the target is lighter than the bar */
  belowBar: boolean;
}

/**
 * Greedy fill from the heaviest plate. With the usual plate sets (each plate at least
 * the sum of the smaller ones you'd stack) greedy is exact; otherwise it gets as close as it can
 * without going over, and `short` says by how much.
 */
export function plateMath(target: number, bar: number, plates: number[], unit: Unit): PlatePlan {
  const sizes = [...new Set(plates.filter((p) => p > 0))].sort((a, b) => b - a);
  const t = Math.max(0, target);
  const perSide: number[] = [];
  let left = Math.round(((t - bar) / 2) * 1000) / 1000;
  if (left > 0) {
    for (const p of sizes) {
      while (left + 1e-6 >= p && perSide.length < 20) {
        perSide.push(p);
        left = Math.round((left - p) * 1000) / 1000;
      }
    }
  }
  const loaded = bar + 2 * perSide.reduce((a, b) => a + b, 0);
  const belowBar = t < bar;
  const short = Math.round((t - loaded) * 100) / 100;
  const label = belowBar
    ? `Lighter than the ${fmtNum(bar)} ${unit} bar`
    : perSide.length
      ? `${fmtNum(bar)} ${unit} bar + ${perSide.map(fmtNum).join(" + ")} each side`
      : `Just the ${fmtNum(bar)} ${unit} bar`;
  return { unit, target: t, bar, perSide, loaded, short: belowBar ? 0 : short, label, belowBar };
}

/** Barbell lifts get the plate calculator. */
export const isBarbell = (equipment: string[] | string | undefined) =>
  (Array.isArray(equipment) ? equipment.join(",") : equipment ?? "").toLowerCase().includes("barbell");
