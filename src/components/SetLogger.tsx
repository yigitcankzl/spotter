"use client";

import { useIsStreaming, useStateField, useTriggerAction } from "@openuidev/react-lang";
import { useEffect, useRef, useState } from "react";
import { PenTick, PlusIcon, SwapIcon } from "./icons";
import { MovementSketchView } from "./MovementSketch";
import { currentUnit } from "@/lib/units";

export interface PlanSet {
  index: number;
  prev: string;
  kg: number;
  reps: number;
  done: boolean;
}
export interface PlanExercise {
  id: string;
  name: string;
  muscles?: string;
  target?: string;
  note?: string;
  restSec?: number;
  swappedFrom?: string | null;
  /** a loaded lift with no weight yet */
  pickWeight?: boolean;
  canSwap?: boolean;
  alternatives?: { name: string; why?: string }[];
  doneSets?: number;
  totalSets?: number;
  sets: PlanSet[];
}

type Row = { kg: string; reps: string; done: boolean; prev: string; pending?: boolean };

const fmt = (n: number) => (Number.isFinite(n) ? String(n) : "");
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function rowsFrom(ex: PlanExercise | null | undefined): Row[] {
  return (ex?.sets ?? []).map((s) => ({
    kg: s.kg > 0 ? fmt(s.kg) : "",
    reps: s.reps > 0 ? fmt(s.reps) : "",
    done: !!s.done,
    prev: s.prev ?? "–",
  }));
}

export function SetLoggerView({
  exercise,
  logged,
  onLog,
  swap,
  onSwap,
}: {
  exercise: PlanExercise | null | undefined;
  logged: unknown;
  onLog: unknown;
  swap?: unknown;
  onSwap?: unknown;
}) {
  const field = useStateField("set", logged);
  const swapField = useStateField("swap", swap);
  const [swapOpen, setSwapOpen] = useState(false);
  const [swapping, setSwapping] = useState(false);
  const triggerAction = useTriggerAction();
  const streaming = useIsStreaming();
  const [rows, setRows] = useState<Row[]>(() => rowsFrom(exercise));
  const [flash, setFlash] = useState<number | null>(null);
  const key = JSON.stringify(exercise?.sets ?? []) + (exercise?.id ?? "");
  const lastKey = useRef(key);

  // Fresh data from the query (after a refetch) wins over local edits, except rows
  // the lifter is still typing into.
  useEffect(() => {
    if (lastKey.current === key) return;
    lastKey.current = key;
    setRows((current) => {
      const next = rowsFrom(exercise);
      return next.concat(current.slice(next.length).filter((r) => !r.done));
    });
  }, [key, exercise]);

  if (!exercise || !exercise.name) {
    return <div className="sl sl--skeleton" aria-hidden />;
  }

  const canLog = !!onLog && !streaming;
  const done = rows.filter((r) => r.done).length;

  const update = (i: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  async function toggle(i: number) {
    const row = rows[i];
    if (!canLog || row.pending) return;
    const willBeDone = !row.done;
    const kg = Number(row.kg || 0);
    const reps = Number(row.reps || 0);
    if (willBeDone && reps <= 0) return;
    update(i, { done: willBeDone, pending: true });
    if (willBeDone) {
      setFlash(i);
      setTimeout(() => setFlash(null), 600);
    }
    field.setValue({ exercise: exercise!.id, index: i, kg, reps, done: willBeDone } as never);
    try {
      await triggerAction(`Log set ${i + 1}`, undefined, onLog as never);
    } finally {
      update(i, { pending: false });
    }
  }

  const alts = exercise.alternatives ?? [];
  const swappable = !!onSwap && exercise.canSwap !== false && done === 0 && alts.length > 0;

  async function doSwap(to: string) {
    if (!canLog || swapping) return;
    setSwapping(true);
    swapField.setValue({ from: exercise!.name, to } as never);
    try {
      await triggerAction(`Swap ${exercise!.name}`, undefined, onSwap as never);
      setSwapOpen(false);
    } finally {
      setSwapping(false);
    }
  }

  function addSet() {
    const last = rows.at(-1);
    setRows((rs) => [...rs, { kg: last?.kg ?? "", reps: last?.reps ?? "", done: false, prev: "–" }]);
  }

  return (
    <section className="sl" aria-label={exercise.name}>
      <header className="sl__head">
        <div className="sl__title-row">
          <MovementSketchView exercise={exercise.id} />
          <h3 className="sl__name">{exercise.name}</h3>
          {swappable ? (
            <button
              type="button"
              className={`sl__swap ${swapOpen ? "is-open" : ""}`}
              onClick={() => setSwapOpen((o) => !o)}
              aria-expanded={swapOpen}
              disabled={!canLog}
            >
              <SwapIcon size={14} /> Swap
            </button>
          ) : null}
          <span className={`sl__count ${done === rows.length && rows.length ? "is-complete" : ""}`}>
            {done}/{rows.length}
          </span>
        </div>
        <div className="sl__meta">
          {[exercise.muscles, exercise.target ? `${exercise.target} reps` : null, exercise.restSec ? `rest ${mmss(exercise.restSec)}` : null]
            .filter(Boolean)
            .join("  ·  ")}
        </div>
        {exercise.note ? <div className="sl__note">{exercise.note}</div> : null}
        {swapOpen && swappable ? (
          <div className="sl__alts" role="group" aria-label={`Alternatives for ${exercise.name}`}>
            {alts.map((a) => (
              <button key={a.name} type="button" className="sl__alt" disabled={swapping} onClick={() => doSwap(a.name)}>
                <MovementSketchView exercise={a.name} size="xs" zoom={false} />
                <span className="sl__alt-text">
                  <b>{a.name}</b>
                  {a.why ? <span>{a.why}</span> : null}
                </span>
              </button>
            ))}
          </div>
        ) : null}
      </header>

      <div className="sl__table" role="table">
        <div className="sl__row sl__row--head" role="row">
          <span role="columnheader">Set</span>
          <span role="columnheader">Previous</span>
          <span role="columnheader">{currentUnit()}</span>
          <span role="columnheader">Reps</span>
          <span role="columnheader" className="sl__check-h">
            Done
          </span>
        </div>
        {rows.map((r, i) => (
          <div
            key={i}
            role="row"
            className={`sl__row ${r.done ? "is-done" : ""} ${flash === i ? "is-flash" : ""}`}
          >
            <span className="sl__idx">{i + 1}</span>
            <button
              type="button"
              className="sl__prev"
              disabled={r.done || r.prev === "–"}
              onClick={() => {
                const m = r.prev.match(/^([\d.]+|BW) × (\d+)/);
                if (m) update(i, { kg: m[1] === "BW" ? "0" : m[1], reps: m[2] });
              }}
              title="Use previous"
            >
              {r.prev}
            </button>
            <input
              className="sl__input"
              inputMode="decimal"
              aria-label={`Set ${i + 1} ${currentUnit()}`}
              value={r.kg}
              placeholder={exercise?.pickWeight ? "pick" : "0"}
              disabled={r.done}
              onChange={(e) => update(i, { kg: e.target.value.replace(/[^\d.]/g, "") })}
            />
            <input
              className="sl__input"
              inputMode="numeric"
              aria-label={`Set ${i + 1} reps`}
              value={r.reps}
              placeholder="0"
              disabled={r.done}
              onChange={(e) => update(i, { reps: e.target.value.replace(/\D/g, "") })}
            />
            <button
              type="button"
              className="sl__check"
              aria-pressed={r.done}
              aria-label={r.done ? `Uncheck set ${i + 1}` : `Complete set ${i + 1}`}
              disabled={!canLog}
              onClick={() => toggle(i)}
            >
              <PenTick size={30} />
            </button>
          </div>
        ))}
      </div>
      <button type="button" className="sl__add" onClick={addSet} disabled={!canLog}>
        <PlusIcon size={16} /> Add set
      </button>
    </section>
  );
}
