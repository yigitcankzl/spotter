"use client";

// Workout mode: a full-screen, one-lift-at-a-time view of today's plan for use in the gym.
// It reads and writes through the same tools as the OpenUI screens (get_today_plan, log_set,
// swap_exercise), so it needs no model call. Its own state (clock, current lift, rest) lives in
// localStorage, so a reload or a minimise comes back to the same place.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { reportStorageError, storageProblem, subscribe } from "@/lib/store";
import { isBarbell } from "@/lib/plates";
import { subscribeSettings, useSettings } from "@/lib/units";
import { toolProvider } from "@/lib/tools";
import { MovementSketchView } from "./MovementSketch";
import { PlateMathView } from "./PlateMath";
import { BackIcon, ChevronIcon, CloseIcon, PencilIcon, PenTick, SwapIcon } from "./icons";

// ── Mode state ──

interface Rest {
  endsAt: number;
  total: number;
  /** lift to move to when the rest ends (the last set of the current lift was just done) */
  advanceTo: number | null;
}
export interface ModeState {
  startedAt: number;
  index: number;
  minimized: boolean;
  rest: Rest | null;
  /** what the lifter dialled in for sets not done yet, per lift id; kept so a reload does not lose it */
  drafts?: Record<string, { kg: number; reps: number }[]>;
  /** the unit the drafts were dialled in (kg when missing) */
  draftsUnit?: "kg" | "lb";
}

const KEY = "spotter.mode.v1";
const listeners = new Set<() => void>();
let state: ModeState | null | undefined;

function read(): ModeState | null {
  if (state !== undefined) return state;
  if (typeof window === "undefined") return null;
  try {
    state = JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    state = null;
  }
  return state ?? null;
}
function write(next: ModeState | null) {
  state = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    // storage blocked: the mode still works for this page, and the app says it won't survive a reload
    reportStorageError();
  }
  listeners.forEach((l) => l());
}
const patch = (p: Partial<ModeState>) => {
  const cur = read();
  if (cur) write({ ...cur, ...p });
};

/** Opens workout mode (or brings a minimised one back). index -1 = jump to the first unfinished lift. */
export function enterWorkoutMode() {
  const cur = read();
  write(cur ? { ...cur, minimized: false } : { startedAt: Date.now(), index: -1, minimized: false, rest: null });
}

export function useWorkoutMode() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => read(),
    () => null,
  );
}

// ── Plan data (same shape the SetLogger gets) ──

interface PlanSet {
  index: number;
  prev: string;
  kg: number;
  reps: number;
  done: boolean;
}
interface PlanExercise {
  id: string;
  name: string;
  muscles?: string;
  equipment?: string;
  target?: string;
  note?: string;
  restSec?: number;
  step?: number;
  reps?: number;
  suggestedKg?: number;
  pickWeight?: boolean;
  canSwap?: boolean;
  alternatives?: { name: string; why?: string }[];
  doneSets: number;
  totalSets: number;
  sets: PlanSet[];
}
interface Plan {
  day: string;
  status: string;
  doneSets: number;
  totalSets: number;
  exercises: PlanExercise[];
}

const fmtKg = (kg: number) => (Number.isInteger(kg) ? String(kg) : kg.toFixed(1).replace(/\.0$/, ""));
const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, "0");
  return `${h ? `${h}:` : ""}${mm}:${String(s % 60).padStart(2, "0")}`;
};
const nextUndone = (ex: PlanExercise | undefined) => ex?.sets.findIndex((s) => !s.done) ?? -1;

function usePlan() {
  const [plan, setPlan] = useState<Plan | null>(null);
  const load = useCallback(async () => setPlan((await toolProvider.get_today_plan({})) as Plan), []);
  useEffect(() => {
    load();
    const offDb = subscribe(() => void load());
    const offUnits = subscribeSettings(() => void load());
    return () => {
      offDb();
      offUnits();
    };
  }, [load]);
  return plan;
}

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

/** Keeps the screen on while the mode is open, where the browser supports it; fails silently. */
function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let live = true;
    const request = () =>
      navigator.wakeLock
        .request("screen")
        .then((l) => {
          if (live) lock = l;
          else l.release().catch(() => {});
        })
        .catch(() => {});
    request();
    const onVisible = () => document.visibilityState === "visible" && request();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", onVisible);
      lock?.release().catch(() => {});
    };
  }, [on]);
}

// ── The mode ──

/** askPanel: the "Ask" sheet (model-written change card), passed in by the app so this file needs no OpenUI library. */
export function WorkoutModeHost({
  onFinish,
  askPanel,
  onNearlyDone,
}: {
  onFinish: () => void;
  askPanel?: (close: () => void) => ReactNode;
  /** the workout is nearly over: the app starts writing the summary now, so Finish opens at once */
  onNearlyDone?: () => void;
}) {
  const mode = useWorkoutMode();
  const plan = usePlan();
  const now = useNow(!!mode);
  useWakeLock(!!mode && !mode.minimized);

  // A saved workout ends the mode.
  useEffect(() => {
    if (mode && plan?.status === "done") write(null);
  }, [mode, plan?.status]);

  if (!mode || !plan || !plan.exercises.length) return null;
  const elapsed = clock(now - mode.startedAt);
  if (mode.minimized) {
    const ex = plan.exercises[Math.max(0, mode.index)];
    const restLeft = mode.rest ? Math.ceil((mode.rest.endsAt - now) / 1000) : 0;
    return (
      <button type="button" className="wm-bar" onClick={enterWorkoutMode}>
        <span className="wm-bar__dot" aria-hidden />
        <span className="wm-bar__day">{plan.day}</span>
        <span className="wm-bar__clock">{elapsed}</span>
        <span className="wm-bar__what">{restLeft > 0 ? `Rest ${clock(restLeft * 1000)}` : ex?.name}</span>
        <span className="wm-bar__go">Resume</span>
      </button>
    );
  }
  return <Mode mode={mode} plan={plan} now={now} elapsed={elapsed} onFinish={onFinish} askPanel={askPanel} onNearlyDone={onNearlyDone} />;
}

function Mode({
  mode,
  plan,
  now,
  elapsed,
  onFinish,
  askPanel,
  onNearlyDone,
}: {
  mode: ModeState;
  plan: Plan;
  now: number;
  elapsed: string;
  onFinish: () => void;
  askPanel?: (close: () => void) => ReactNode;
  onNearlyDone?: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const list = plan.exercises;
  const firstOpen = Math.max(0, list.findIndex((e) => e.doneSets < e.totalSets));
  const index = mode.index < 0 || mode.index >= list.length ? firstOpen : mode.index;
  const ex = list[index];
  const [overview, setOverview] = useState(false);
  const [swapOpen, setSwapOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(false);
  const [platesOpen, setPlatesOpen] = useState(false);
  const { unit } = useSettings();
  // Dialled-in weights from before a kg/lb switch are in the other unit: start from the plan again.
  const drafts = (mode.draftsUnit ?? "kg") === unit ? (mode.drafts ?? {}) : {};

  useEffect(() => {
    if (mode.index !== index) patch({ index });
  }, [mode.index, index]);
  useEffect(() => {
    setSwapOpen(false);
    setPlatesOpen(false);
  }, [index]);

  const restLeft = mode.rest ? Math.ceil((mode.rest.endsAt - now) / 1000) : 0;
  const resting = !!mode.rest && restLeft > 0;

  // Rest over: buzz, flash, and move on to the next lift if this one is finished.
  const endRest = useCallback((buzz: boolean) => {
    const rest = read()?.rest;
    if (!rest) return;
    if (buzz) {
      if ("vibrate" in navigator) navigator.vibrate?.([180, 80, 180]);
      setFlash(true);
      setTimeout(() => setFlash(false), 1600);
    }
    patch({ rest: null, ...(rest.advanceTo !== null ? { index: rest.advanceTo } : {}) });
  }, []);
  useEffect(() => {
    if (mode.rest && restLeft <= 0) endRest(true);
  }, [mode.rest, restLeft, endRest]);

  const go = (i: number) => {
    if (i < 0 || i >= list.length) return;
    patch({ index: i });
    setOverview(false);
  };

  // Swipe left / right between lifts (not when the gesture starts on a control).
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button, input, a")) return;
    swipe.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (Math.abs(dx) > 70 && Math.abs(dy) < 60) go(index + (dx < 0 ? 1 : -1));
  };

  const rowsFor = (e: PlanExercise) =>
    e.sets.map((s, i) => (s.done ? { kg: s.kg, reps: s.reps } : (drafts[e.id]?.[i] ?? { kg: s.kg, reps: s.reps })));
  const rows = rowsFor(ex);
  // A new weight carries on to the sets after it that are not done yet, as in most gym apps.
  const setDraft = (i: number, p: Partial<{ kg: number; reps: number }>) => {
    const cur = rowsFor(ex);
    cur.forEach((row, j) => {
      if (j === i) cur[j] = { ...row, ...p };
      else if (j > i && p.kg !== undefined && !ex.sets[j].done) cur[j] = { ...row, kg: p.kg };
    });
    patch({ drafts: { ...drafts, [ex.id]: cur }, draftsUnit: unit });
  };

  async function tick(i: number) {
    if (busy) return;
    const done = !ex.sets[i].done;
    const { kg, reps } = rows[i];
    if (done && reps <= 0) return;
    setBusy(true);
    try {
      await toolProvider.log_set({ set: { exercise: ex.id, index: i, kg, reps, done } });
      if (done) {
        const finishedLift = ex.sets.every((s, j) => j === i || s.done);
        const nextLift = list.findIndex((e, j) => j > index && e.doneSets < e.totalSets);
        const anyOpen = list.some((e, j) => (j === index ? !finishedLift : e.doneSets < e.totalSets));
        // Three quarters done, or on the last lift: start the summary in the background.
        const total = list.reduce((n, e) => n + e.totalSets, 0);
        const logged = list.reduce((n, e) => n + e.doneSets, 0) + 1;
        if (!anyOpen || logged >= total * 0.75 || nextLift < 0) onNearlyDone?.();
        if (anyOpen) {
          const total = ex.restSec ?? 90;
          patch({ rest: { endsAt: Date.now() + total * 1000, total, advanceTo: finishedLift ? (nextLift >= 0 ? nextLift : firstOpen) : null } });
        }
      }
    } finally {
      setBusy(false);
    }
  }

  async function swapTo(name: string) {
    setBusy(true);
    try {
      await toolProvider.swap_exercise({ swap: { from: ex.name, to: name } });
      patch({ drafts: { ...drafts, [ex.id]: [] }, draftsUnit: unit });
      setSwapOpen(false);
    } finally {
      setBusy(false);
    }
  }

  const finish = () => {
    write(null);
    onFinish();
  };

  // What comes after the rest.
  const nextSet = nextUndone(ex);
  // Keep the set that is up next on screen (phones show about one and a half set rows under the sketch).
  useEffect(() => {
    if (!resting && nextSet > 0) document.querySelector(".wm__set.is-next")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [resting, nextSet, index]);
  // Plate math follows the set that is up next (or the first set once all are done).
  const barbell = isBarbell(ex.equipment);
  const plateSet = nextSet >= 0 ? nextSet : 0;
  const plateWeight = rows[plateSet]?.kg ?? 0;
  const restNext =
    mode.rest?.advanceTo != null ? list[mode.rest.advanceTo] : nextSet >= 0 ? null : list.find((e, j) => j > index && e.doneSets < e.totalSets);

  return (
    <div className={`wm ${flash ? "is-flash" : ""} ${asking ? "is-asking" : ""}`} role="dialog" aria-modal="true" aria-label={`Workout mode: ${plan.day}`}>
      <header className="wm__top">
        <button type="button" className="wm__icon" onClick={() => patch({ minimized: true })} aria-label="Minimise workout">
          <ChevronIcon size={22} style={{ transform: "rotate(90deg)" }} />
        </button>
        <div className="wm__title">
          <b>{plan.day}</b>
          <span className="wm__clock" role="timer" aria-label="Workout time">
            {elapsed}
          </span>
        </div>
        {askPanel ? (
          <button type="button" className="btn btn--ghost btn--sm wm__ask-btn" onClick={() => setAsking(true)} aria-expanded={asking}>
            <PencilIcon size={16} /> Ask
          </button>
        ) : null}
        <span className="wm__count">
          {plan.doneSets}/{plan.totalSets}
          <small>sets</small>
        </span>
        {/* Finish only once a set is logged; before that the mode can just be closed. */}
        {plan.doneSets > 0 ? (
          <button type="button" className="btn btn--secondary btn--sm wm__finish" onClick={finish}>
            Finish
          </button>
        ) : (
          <button type="button" className="btn btn--ghost btn--sm wm__finish" onClick={() => write(null)}>
            Close
          </button>
        )}
      </header>
      <div className="wm__progress" aria-hidden>
        <span style={{ width: `${plan.totalSets ? (plan.doneSets / plan.totalSets) * 100 : 0}%` }} />
      </div>
      {storageProblem() ? (
        <div className="storage-warn" role="alert">
          This browser isn’t saving your log. Sets you log now are lost when the tab closes.
        </div>
      ) : null}
      {/* In the flow under the header, so it never covers a set row. */}
      {flash ? (
        <div className="wm__go" role="status">
          Rest’s up. Next set!
        </div>
      ) : null}

      {asking && askPanel ? askPanel(() => setAsking(false)) : null}

      <div className="wm__layout">
        <nav className={`wm__overview ${overview ? "is-open" : ""}`} aria-label="All lifts">
          <div className="wm__overview-head">
            <b>Today’s lifts</b>
            <button type="button" className="wm__icon wm__overview-close" onClick={() => setOverview(false)} aria-label="Close list">
              <CloseIcon size={18} />
            </button>
          </div>
          <ol>
            {list.map((e, i) => (
              <li key={e.id}>
                <button type="button" className={`wm__lift ${i === index ? "is-current" : ""} ${e.doneSets === e.totalSets ? "is-done" : ""}`} onClick={() => go(i)}>
                  <MovementSketchView exercise={e.id} size="xs" zoom={false} />
                  <span className="wm__lift-name">{e.name}</span>
                  <span className="wm__lift-sets">
                    {e.doneSets === e.totalSets ? <PenTick size={18} /> : null}
                    {e.doneSets}/{e.totalSets}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </nav>

        <main className="wm__page" onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
          {resting ? (
            <section className="wm__rest" role="timer" aria-live="polite" aria-label="Rest">
              <div className="wm__rest-label">Rest</div>
              <div className="wm__rest-time">{clock(restLeft * 1000)}</div>
              <div className="wm__rest-bar">
                <span style={{ width: `${Math.min(100, (restLeft / (mode.rest!.total || 1)) * 100)}%` }} />
              </div>
              <div className="wm__rest-btns">
                <button type="button" className="btn btn--secondary" onClick={() => patch({ rest: { ...mode.rest!, endsAt: Math.max(Date.now(), mode.rest!.endsAt - 15000) } })}>
                  −15
                </button>
                <button type="button" className="btn btn--secondary" onClick={() => patch({ rest: { ...mode.rest!, endsAt: mode.rest!.endsAt + 15000, total: mode.rest!.total + 15 } })}>
                  +15
                </button>
                <button type="button" className="btn btn--primary" onClick={() => endRest(false)}>
                  Skip
                </button>
              </div>
              <div className="wm__next">
                <span className="wm__next-label">Next</span>
                {restNext ? (
                  <div className="wm__next-lift">
                    <MovementSketchView exercise={restNext.id} size="md" zoom={false} />
                    <div>
                      <b>{restNext.name}</b>
                      <span>
                        {restNext.target} · {fmtKg(restNext.sets.find((s) => !s.done)?.kg ?? 0)} {unit}
                      </span>
                    </div>
                  </div>
                ) : nextSet >= 0 ? (
                  <b className="wm__next-set">
                    Set {nextSet + 1} · {rows[nextSet].kg > 0 ? `${fmtKg(rows[nextSet].kg)} × ${rows[nextSet].reps}` : `${rows[nextSet].reps} reps`}
                  </b>
                ) : (
                  <b className="wm__next-set">Last set done</b>
                )}
              </div>
            </section>
          ) : (
            <section className="wm__lift-page" aria-label={ex.name}>
              <div className="wm__lift-head">
                <span className="wm__lift-pos">
                  Lift {index + 1} of {list.length}
                </span>
                <h2>{ex.name}</h2>
                <div className="wm__target">
                  <b>{ex.target}</b>
                  {barbell && plateWeight > 0 ? (
                    // Tap the weight on a barbell lift: the plates for the next set take the sketch's place.
                    <button type="button" className={`wm__plates-btn ${platesOpen ? "is-open" : ""}`} onClick={() => setPlatesOpen((o) => !o)} aria-expanded={platesOpen}>
                      <PlateIcon />
                      {fmtKg(plateWeight)} {unit} {platesOpen ? "· hide plates" : "· plates"}
                    </button>
                  ) : ex.suggestedKg ? (
                    <span>
                      {fmtKg(ex.suggestedKg)} {unit} suggested
                    </span>
                  ) : ex.pickWeight ? (
                    <span>Pick a weight</span>
                  ) : null}
                </div>
                {ex.note ? <p className="wm__note">{ex.note}</p> : null}
              </div>
              {platesOpen && barbell ? (
                <div className="wm__plates">
                  <PlateMathView weight={plateWeight} title={`Set ${plateSet + 1}`} />
                </div>
              ) : (
                <div className="wm__sketch">
                  <MovementSketchView exercise={ex.id} size="lg" />
                </div>
              )}
              {ex.canSwap !== false && ex.doneSets === 0 && ex.alternatives?.length ? (
                <div className="wm__swap">
                  <button type="button" className={`sl__swap ${swapOpen ? "is-open" : ""}`} onClick={() => setSwapOpen((o) => !o)} aria-expanded={swapOpen}>
                    <SwapIcon size={14} /> Swap
                  </button>
                  {swapOpen ? (
                    <div className="sl__alts" role="group" aria-label={`Alternatives for ${ex.name}`}>
                      {ex.alternatives.map((a) => (
                        <button key={a.name} type="button" className="sl__alt" disabled={busy} onClick={() => swapTo(a.name)}>
                          <MovementSketchView exercise={a.name} size="xs" zoom={false} />
                          <span className="sl__alt-text">
                            <b>{a.name}</b>
                            {a.why ? <span>{a.why}</span> : null}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
              <ol className="wm__sets">
                {ex.sets.map((s, i) => (
                  <li key={i} className={`wm__set ${s.done ? "is-done" : ""} ${i === nextSet ? "is-next" : ""}`}>
                    <span className="wm__set-n">{i + 1}</span>
                    <span className="wm__set-prev">
                      <small>Last</small>
                      {s.prev}
                    </span>
                    <span className="wm__set-steps">
                      <Stepper label={`Set ${i + 1} ${unit}`} unit={unit} blank={ex.pickWeight} value={rows[i].kg} step={ex.step ?? 2.5} disabled={s.done} onChange={(v) => setDraft(i, { kg: v })} />
                      <Stepper label={`Set ${i + 1} reps`} unit="reps" value={rows[i].reps} step={1} disabled={s.done} onChange={(v) => setDraft(i, { reps: v })} />
                    </span>
                    <button type="button" className="wm__tick" aria-pressed={s.done} aria-label={s.done ? `Undo set ${i + 1}` : `Done set ${i + 1}`} disabled={busy} onClick={() => tick(i)}>
                      <PenTick size={34} />
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </main>
      </div>

      <footer className="wm__nav">
        <button type="button" className="btn btn--ghost wm__nav-btn" onClick={() => go(index - 1)} disabled={index === 0} aria-label="Previous lift">
          <BackIcon size={18} /> Prev
        </button>
        <button type="button" className="btn btn--ghost wm__nav-list" onClick={() => setOverview((o) => !o)} aria-expanded={overview}>
          All lifts
        </button>
        <button type="button" className="btn btn--ghost wm__nav-btn" onClick={() => go(index + 1)} disabled={index === list.length - 1} aria-label="Next lift">
          Next <BackIcon size={18} style={{ transform: "rotate(180deg)" }} />
        </button>
      </footer>
    </div>
  );
}

function Stepper({ label, unit, value, step, disabled, blank, onChange }: { label: string; unit: string; value: number; step: number; disabled?: boolean; blank?: boolean; onChange: (v: number) => void }) {
  // blank: a loaded lift with no weight yet shows an empty "pick" field, not 0.
  const show = (v: number) => (blank && v <= 0 ? "" : fmtKg(v));
  const [text, setText] = useState(show(value));
  useEffect(() => setText(show(value)), [value, blank]);
  const set = (v: number) => onChange(Math.max(0, Math.round(v * 100) / 100));
  return (
    <div className={`wm__step ${disabled ? "is-disabled" : ""}`}>
      <button type="button" onClick={() => set(value - step)} disabled={disabled || value <= 0} aria-label={`${label} minus ${fmtKg(step)}`}>
        −
      </button>
      <label>
        <input
          inputMode="decimal"
          className={text.length > 4 ? "is-long" : undefined}
          aria-label={label}
          value={text}
          placeholder={blank ? "pick" : undefined}
          disabled={disabled}
          onChange={(e) => setText(e.target.value.replace(/[^\d.]/g, ""))}
          onBlur={() => set(Number(text) || 0)}
        />
        <small>{unit}</small>
      </label>
      <button type="button" onClick={() => set(value + step)} disabled={disabled} aria-label={`${label} plus ${fmtKg(step)}`}>
        +
      </button>
    </div>
  );
}

/** A plate seen edge-on beside a bar: the button mark for the plate calculator. */
function PlateIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d="M2 12h3M19 12h3" />
      <rect x="6" y="4" width="4" height="16" rx="1.5" />
      <rect x="11" y="6.5" width="3" height="11" rx="1.2" />
      <path d="M15 10v4h3v-4z" />
    </svg>
  );
}
