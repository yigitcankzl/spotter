"use client";

import { useIsStreaming, useStateField, useTriggerAction } from "@openuidev/react-lang";
import { createContext, useContext, useState, type ReactNode } from "react";
import { ArrowUpIcon, ChevronIcon, HeartPulseIcon, InfoIcon, PenCircle, PenStar, PenTick, SparkIcon, SwapIcon } from "./icons";
import { MovementSketchView } from "./MovementSketch";
import { ProgramStart } from "./ProgramStart";
import { currentUnit } from "@/lib/units";
import { chooseAdjustment, liveProposal } from "@/lib/tools";
import { enterWorkoutMode, useWorkoutMode } from "./WorkoutMode";
import { loadDB } from "@/lib/store";
import { isoDate } from "@/lib/dates";
import { addsToTitle } from "@/lib/program-text";

/** What the summary asks once the workout is saved: the model writes the "Next time" screen. */
export const NEXT_TIME_QUESTION = "What should I change next time?";

const n = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);
const kgFmt = (v: number) => (v >= 10000 ? `${(v / 1000).toFixed(1)}${currentUnit() === "lb" ? "k" : "t"}` : v.toLocaleString("en-US"));

// ── Layout ──

/** What the app shows in a screen's header besides the model's title: the question, and a "fixed" tag. */
export const ScreenCaption = createContext<{ asked?: string; tag?: string }>({});

export function ScreenView({ title, subtitle, children }: { title?: string; subtitle?: string | null; children: ReactNode }) {
  const { asked, tag } = useContext(ScreenCaption);
  return (
    <div className="screen">
      <header className="screen__head">
        {addsToTitle(title, subtitle) ? <div className="screen__sub">{subtitle}</div> : null}
        <h1 className="screen__title">{title || <span className="skeleton-text skeleton-text--lg" />}</h1>
        {asked || tag ? (
          <p className="screen__asked">
            {asked ? <span title={asked}>“{asked}”</span> : null}
            {tag ? <span className="screen__tag">{tag}</span> : null}
          </p>
        ) : null}
      </header>
      <div className="screen__body">{children}</div>
    </div>
  );
}

export function SectionView({ title, action, children }: { title?: string | null; action?: string | null; children: ReactNode }) {
  return (
    <section className="section">
      {title ? (
        <div className="section__head">
          <h2>{title}</h2>
          {action ? <span className="section__action">{action}</span> : null}
        </div>
      ) : null}
      <div className="section__body">{children}</div>
    </section>
  );
}

export function StatRowView({ children }: { children: ReactNode }) {
  return <div className="stats">{children}</div>;
}

export function StatView({ label, value, hint, tone }: { label: string; value: unknown; hint?: string | null; tone?: string | null }) {
  const empty = value === null || value === undefined || value === "";
  return (
    <div className={`stat ${tone ? `stat--${tone}` : ""}`}>
      <div className="stat__label">{label}</div>
      <div className="stat__value">
        {empty ? (
          <span className="skeleton-text" />
        ) : tone === "pr" ? (
          // A record gets the pen loop, the way you'd circle it in a paper log.
          <span className="stat__circled">
            <StatValue value={value} />
            <PenCircle className="pen-loop" />
          </span>
        ) : (
          <StatValue value={value} />
        )}
      </div>
      {hint ? <div className="stat__hint">{hint}</div> : null}
    </div>
  );
}

function StatValue({ value }: { value: unknown }) {
  if (typeof value === "number") return <>{value.toLocaleString("en-US")}</>;
  const text = String(value);
  const m = text.match(/^([+−-]?[\d.,]+)\s(kg|lb|sets|min|reps)$/);
  // A word value ("Up", "Upper B", "No PRs today") is written by hand; numbers stay in the clean face.
  if (!m) return /\d/.test(text) ? <>{text}</> : <span className="stat__word">{text}</span>;
  return (
    <span className={`stat__num ${m[1].length > 5 ? "stat__num--long" : ""}`}>
      {m[1]}
      <small className="stat__unit">{m[2]}</small>
    </span>
  );
}

export function TextView({ content, tone }: { content: unknown; tone?: string | null }) {
  if (content === null || content === undefined || content === "") return null;
  return <p className={`text text--${tone ?? "body"}`}>{String(content)}</p>;
}

export function NoteView({ kind, title, body }: { kind?: string | null; title: string; body?: string | null }) {
  const k = kind ?? "info";
  return (
    <div className={`note note--${k}`}>
      <span className="note__icon">{k === "tip" ? <SparkIcon size={18} /> : <InfoIcon size={18} />}</span>
      <div>
        <div className="note__title">{title}</div>
        {body ? <div className="note__body">{body}</div> : null}
      </div>
    </div>
  );
}

export function HealthNoteView() {
  return (
    <div className="note note--health" role="note">
      <span className="note__icon">
        <HeartPulseIcon size={18} />
      </span>
      <div>
        <div className="note__title">If pain persists, see a professional</div>
        <div className="note__body">
          Stop any movement that hurts. Spotter can suggest training changes but can’t assess an injury; a doctor or
          physiotherapist can.
        </div>
      </div>
    </div>
  );
}

export function FollowUpsView({ items }: { items: string[] }) {
  const trigger = useTriggerAction();
  const streaming = useIsStreaming();
  const list = (items ?? []).filter((s) => typeof s === "string" && s.trim()).slice(0, 4);
  if (!list.length) return null;
  return (
    <div className="followups">
      {list.map((q) => (
        <button key={q} type="button" className="chip" disabled={streaming} onClick={() => trigger(q)}>
          {q}
          <ChevronIcon size={14} />
        </button>
      ))}
    </div>
  );
}

export function ActionButtonView({ label, action, variant }: { label: string; action?: unknown; variant?: string | null }) {
  const trigger = useTriggerAction();
  const streaming = useIsStreaming();
  return (
    <button
      type="button"
      className={`btn btn--${variant ?? "primary"}`}
      disabled={streaming}
      onClick={() => trigger(label, undefined, action as never)}
    >
      {label}
    </button>
  );
}

// ── Workout ──

interface PlanLike {
  day?: string;
  skippedLabel?: string;
  dateLabel?: string;
  status?: string;
  doneSets?: number;
  totalSets?: number;
  progressPct?: number;
  estMinutes?: number;
  volumeKg?: number;
  lastTime?: string;
  focus?: string;
}

export function WorkoutProgressView({ plan }: { plan: PlanLike | null | undefined }) {
  const mode = useWorkoutMode();
  const trigger = useTriggerAction();
  const streaming = useIsStreaming();
  const done = n(plan?.doneSets);
  const total = n(plan?.totalSets);
  const pct = total ? Math.round((done / total) * 100) : 0;
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <div className="wp">
      <div className="wp__ring" aria-label={`${done} of ${total} sets done`}>
        <svg width="64" height="64" viewBox="0 0 64 64">
          <circle cx="32" cy="32" r={r} className="wp__track" />
          <circle
            cx="32"
            cy="32"
            r={r}
            className="wp__fill"
            strokeDasharray={c}
            strokeDashoffset={c - (c * pct) / 100}
            transform="rotate(-90 32 32)"
          />
        </svg>
        <span>{pct}%</span>
      </div>
      <div className="wp__stats">
        <div>
          <b>{total ? `${done}/${total}` : "–"}</b>
          <span>sets</span>
        </div>
        <div>
          <b>{plan?.estMinutes ? `~${plan.estMinutes}` : "–"}</b>
          <span>min</span>
        </div>
        <div>
          <b>{plan ? kgFmt(n(plan.volumeKg)) : "–"}</b>
          <span>{currentUnit()} lifted</span>
        </div>
      </div>
      {plan?.skippedLabel ? <div className="wp__foot wp__skipped">{plan.skippedLabel}</div> : null}
      {plan?.lastTime ? <div className="wp__foot">{[plan.focus, plan.lastTime].filter(Boolean).join(" · ")}</div> : null}
      {plan && plan.status !== "done" && total ? (
        <button type="button" className="btn btn--primary wp__start" onClick={enterWorkoutMode}>
          {mode ? "Resume workout mode" : done ? "Continue in workout mode" : "Start workout"}
        </button>
      ) : null}
      {/* Finish only once something is logged; it asks for the summary screen. */}
      {plan && plan.status !== "done" && done > 0 ? (
        <button type="button" className="btn btn--secondary wp__start" disabled={streaming} onClick={() => trigger("Finish my workout")}>
          Finish workout
        </button>
      ) : null}
    </div>
  );
}

// ── Week / volume ──

interface WeekLike {
  label?: string;
  range?: string;
  muscles?: { muscle: string; sets: number; lastWeek?: number }[];
  days?: { day: string; trained: boolean; sets: number; label?: string; isToday?: boolean; isFuture?: boolean }[];
}

export function MuscleVolumeView({ week, show }: { week: WeekLike | null | undefined; show?: string | null }) {
  const rows = (week?.muscles ?? []).filter((m) => show !== "trained" || m.sets > 0);
  const max = Math.max(20, ...rows.map((m) => Math.max(m.sets, m.lastWeek ?? 0)));
  if (!rows.length) return <div className="mv mv--loading" />;
  return (
    <div className="mv">
      <div className="mv__legend">
        <span>Hard sets per muscle</span>
        <span>
          <i className="mv__ghost-key" /> last week · <i className="mv__band-key" /> 10–20 sets
        </span>
      </div>
      {rows.map((m) => {
        const w = (m.sets / max) * 100;
        const ghost = ((m.lastWeek ?? 0) / max) * 100;
        return (
          <div key={m.muscle} className={`mv__row ${m.sets === 0 ? "is-zero" : ""}`}>
            <span className="mv__name">{m.muscle}</span>
            <div className="mv__track">
              <div className="mv__band" style={{ left: `${(10 / max) * 100}%`, width: `${(10 / max) * 100}%` }} />
              <div className="mv__bar" style={{ width: `${w}%` }} />
              {m.lastWeek ? <div className="mv__ghost" style={{ left: `${ghost}%` }} /> : null}
            </div>
            <span className="mv__val">{m.sets ? (Number.isInteger(m.sets) ? m.sets : m.sets.toFixed(1)) : "–"}</span>
          </div>
        );
      })}
    </div>
  );
}

export function WeekStripView({ week }: { week: WeekLike | null | undefined }) {
  const days = week?.days ?? [];
  if (!days.length) return <div className="ws ws--loading" />;
  return (
    <div className="ws">
      {days.map((d) => (
        <div
          key={d.day}
          className={`ws__day ${d.trained ? "is-trained" : ""} ${d.isToday ? "is-today" : ""} ${d.isFuture ? "is-future" : ""}`}
          title={d.label || undefined}
        >
          <span className="ws__name">{d.day.slice(0, 1)}</span>
          <span className="ws__dot">{d.trained ? d.sets : ""}</span>
          <span className="ws__label">{d.label ? d.label : d.isToday ? "Today" : ""}</span>
        </div>
      ))}
    </div>
  );
}

// ── Lists ──

interface SessionLike {
  label: string;
  day: string;
  sets: number;
  volumeKg: number;
  minutes?: number | null;
  topLift?: string;
  deload?: boolean;
}

export function SessionListView({ sessions }: { sessions: SessionLike[] | null | undefined }) {
  const list = sessions ?? [];
  if (!list.length) return <div className="list list--empty">No workouts yet.</div>;
  return (
    <ul className="list">
      {list.map((s, i) => (
        <li key={i} className="list__item">
          <div className="list__main">
            <div className="list__title">
              {s.day}
              {s.deload ? <span className="tag">Deload</span> : null}
            </div>
            <div className="list__sub">{[s.label, s.topLift].filter(Boolean).join(" · ")}</div>
          </div>
          <div className="list__side">
            <b>{s.sets} sets</b>
            <span>{kgFmt(n(s.volumeKg))} {currentUnit()}{s.minutes ? ` · ${s.minutes} min` : ""}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

interface RecordLike {
  exercise: string;
  topSet: string;
  e1rm: number;
  label: string;
  recent?: boolean;
}

export function RecordListView({ records }: { records: RecordLike[] | null | undefined }) {
  const list = records ?? [];
  if (!list.length) return <div className="list list--empty">No records to show here.</div>;
  return (
    <ul className="list">
      {list.map((r, i) => (
        <li key={i} className="list__item">
          <span className="list__sketch">
            <MovementSketchView exercise={r.exercise} size="xs" />
          </span>
          <div className="list__main">
            <div className="list__title">
              {r.exercise}
              {r.recent ? (
                <span className="tag tag--pr">
                  <PenStar size={16} /> New
                </span>
              ) : null}
            </div>
            <div className="list__sub">
              {r.topSet} · {r.label}
            </div>
          </div>
          <div className="list__side">
            <b>{r.e1rm} {currentUnit()}</b>
            <span>e1RM</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

interface ExerciseLike {
  found?: boolean;
  name?: string;
  muscles?: string;
  secondary?: string;
  equipment?: string;
  description?: string;
  lastDone?: string;
  bestE1rm?: number | null;
  inProgram?: boolean;
  source?: string;
  sourceUrl?: string;
}

export function ExerciseCardView({ exercise, action, actionLabel }: { exercise: ExerciseLike | null | undefined; action?: unknown; actionLabel?: string | null }) {
  const trigger = useTriggerAction();
  const streaming = useIsStreaming();
  if (!exercise || !exercise.name) return <div className="ex ex--loading" />;
  if (exercise.found === false) return <div className="ex">No exercise called “{exercise.name}” in the catalog.</div>;
  return (
    <article className="ex">
      <div className="ex__head">
        <MovementSketchView exercise={exercise.name} size="md" />
        <h3>{exercise.name}</h3>
        {exercise.inProgram ? <span className="tag">In your program</span> : null}
      </div>
      <div className="ex__chips">
        {exercise.muscles ? <span className="pill pill--accent">{exercise.muscles}</span> : null}
        {exercise.secondary ? <span className="pill">{exercise.secondary}</span> : null}
        {exercise.equipment ? <span className="pill">{exercise.equipment}</span> : null}
      </div>
      {exercise.description ? <p className="ex__desc">{exercise.description}</p> : null}
      {exercise.lastDone || exercise.bestE1rm ? (
        <div className="ex__mine">
          {exercise.lastDone ? <div><span>Last time</span> {exercise.lastDone}</div> : null}
          {exercise.bestE1rm ? <div><span>Best e1RM</span> {exercise.bestE1rm} {currentUnit()}</div> : null}
        </div>
      ) : null}
      {action ? (
        <button type="button" className="btn btn--secondary" disabled={streaming} onClick={() => trigger(actionLabel ?? "Select", undefined, action as never)}>
          {actionLabel ?? "Select"}
        </button>
      ) : null}
      {exercise.source ? (
        <a className="ex__src" href={exercise.sourceUrl} target="_blank" rel="noreferrer">
          {exercise.source}
        </a>
      ) : null}
    </article>
  );
}

// ── Layout: two columns on wide screens, one column on phones ──

export function ColumnsView({ main, side }: { main: ReactNode; side: ReactNode }) {
  return (
    <div className="cols">
      <div className="cols__main">{main}</div>
      <aside className="cols__side">{side}</aside>
    </div>
  );
}

// ── Swap ──

interface SwapOptionsLike {
  found?: boolean;
  from?: { name?: string; muscles?: string; equipment?: string };
  canSwap?: boolean;
  status?: string;
  options?: { name: string; muscles?: string; equipment?: string; why?: string }[];
}

export function SwapListView({ options, swap, onSwap }: { options: SwapOptionsLike | null | undefined; swap: unknown; onSwap: unknown }) {
  const field = useStateField("swap", swap);
  const trigger = useTriggerAction();
  const streaming = useIsStreaming();
  const [done, setDone] = useState<{ from: string; to: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const from = options?.from?.name ?? "";
  if (!options || !from) return <div className="swap swap--loading" aria-hidden />;
  if (options.found === false) return <div className="swap swap--empty">No exercise called “{from}” in the catalog.</div>;
  if (done) {
    return (
      <div className="swap swap--done" role="status">
        <span className="swap__ok">
          <PenTick size={28} />
        </span>
        <div className="swap__done-text">
          <b>{done.to}</b> replaces {done.from} in today’s workout.
        </div>
        <button type="button" className="btn btn--secondary btn--sm" onClick={() => trigger("What should I do today?")}>
          Back to workout
        </button>
      </div>
    );
  }
  const list = options.options ?? [];
  const blocked = options.canSwap === false;
  async function pick(to: string) {
    if (busy || streaming || blocked || !onSwap) return;
    setBusy(true);
    setError(null);
    field.setValue({ from, to } as never);
    try {
      await trigger(`Swap ${from}`, undefined, onSwap as never);
      setDone({ from, to });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="swap">
      <div className="swap__from">
        <span>Replacing</span>
        <b>{from}</b>
        {options.from?.equipment ? <em>{options.from.equipment}</em> : null}
      </div>
      {blocked && options.status ? <div className="swap__status">{options.status}</div> : null}
      {error ? <div className="swap__status">{error}</div> : null}
      <ul className="swap__list">
        {list.map((o) => (
          <li key={o.name}>
            <MovementSketchView exercise={o.name} size="sm" />
            <div className="swap__main">
              <b>{o.name}</b>
              <span>{[o.why, o.muscles].filter(Boolean).join(" · ")}</span>
            </div>
            {onSwap && !blocked ? (
              <button type="button" className="btn btn--secondary btn--sm" disabled={busy || streaming} onClick={() => pick(o.name)}>
                <SwapIcon size={14} /> Swap in
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ── Workout summary ──

interface SummaryLike {
  found?: boolean;
  status?: string;
  statusLabel?: string;
  setsLabel?: string;
  volumeLabel?: string;
  minutesLabel?: string;
  compareLabel?: string;
  prLabel?: string;
  prCount?: number;
  lifts?: { name: string; today: string; last: string; change: string; trend?: string }[];
}

export function WorkoutSummaryView({ summary, onSave }: { summary: SummaryLike | null | undefined; onSave?: unknown }) {
  const trigger = useTriggerAction();
  const [saving, setSaving] = useState(false);
  if (!summary || summary.status === undefined) return <div className="sum sum--loading" aria-hidden />;
  if (summary.found === false) return <div className="list list--empty">No sets logged today yet.</div>;
  return (
    <div className="sum">
      <div className={`sum__status ${summary.status === "saved" ? "is-saved" : ""}`}>
        {summary.status === "saved" ? <PenTick size={20} /> : null}
        {summary.statusLabel}
      </div>
      <div className="stats sum__stats">
        <StatView label="Sets" value={summary.setsLabel} />
        <StatView label="Lifted" value={summary.volumeLabel} hint={summary.compareLabel} tone="accent" />
        <StatView label={summary.prCount ? "New PRs" : "PRs"} value={summary.prCount ? summary.prCount : "None new"} hint={summary.prCount ? undefined : summary.prLabel} tone={summary.prCount ? "pr" : null} />
        <StatView label="Time" value={summary.minutesLabel} />
      </div>
      <div className="sum__table" role="table">
        <div className="sum__row sum__row--head" role="row">
          <span role="columnheader">Lift</span>
          <span role="columnheader">Today</span>
          <span role="columnheader">Last time</span>
        </div>
        {(summary.lifts ?? []).map((l) => (
          <div className="sum__row" role="row" key={l.name}>
            <span className="sum__name">
              {l.name}
              <em className={`sum__chg sum__chg--${l.trend ?? "flat"}`}>{l.change}</em>
            </span>
            <span>{l.today}</span>
            <span className="sum__last">{l.last}</span>
          </div>
        ))}
      </div>
      {onSave && summary.status === "open" ? (
        <button
          type="button"
          className="btn btn--primary sum__save"
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            try {
              await trigger("Save workout", undefined, onSave as never);
            } finally {
              setSaving(false);
            }
            // Saved: straight on to the "Next time" screen.
            const today = loadDB().sessions.find((x) => x.date === isoDate(new Date()));
            if (today?.status === "done") trigger(NEXT_TIME_QUESTION);
          }}
        >
          Save workout
        </button>
      ) : null}
      {summary.status === "saved" ? (
        <button type="button" className="btn btn--secondary sum__save" onClick={() => trigger(NEXT_TIME_QUESTION)}>
          Plan next time
        </button>
      ) : null}
    </div>
  );
}

// ── Session detail ──

interface SessionDetailLike {
  found?: boolean;
  title?: string;
  setsLabel?: string;
  volumeLabel?: string;
  compareLabel?: string;
  minutesLabel?: string;
  lifts?: { name: string; sets: string; top?: string }[];
}

export function SessionDetailView({ session }: { session: SessionDetailLike | null | undefined }) {
  if (!session || session.found === undefined) return <div className="sum sum--loading" aria-hidden />;
  if (!session.found) return <div className="list list--empty">No workouts logged yet.</div>;
  return (
    <div className="sd">
      <div className="stats">
        <StatView label="Workout" value={session.title} />
        <StatView label="Sets" value={session.setsLabel} />
        <StatView label="Lifted" value={session.volumeLabel} hint={session.compareLabel} tone="accent" />
      </div>
    <ul className="list">
      {(session.lifts ?? []).map((l) => (
        <li key={l.name} className="list__item">
          <div className="list__main">
            <div className="list__title">{l.name}</div>
            <div className="list__sub">{l.sets}</div>
          </div>
          {l.top ? (
            <div className="list__side">
              <b>{l.top}</b>
              <span>top set</span>
            </div>
          ) : null}
        </li>
      ))}
    </ul>
    </div>
  );
}

// ── Form guide ──

interface FormGuideLike {
  found?: boolean;
  hasGuide?: boolean;
  name?: string;
  muscles?: string;
  equipment?: string;
  setup?: string;
  steps?: string[];
  mistakes?: string[];
  description?: string;
  source?: string;
  sourceUrl?: string;
}

export function FormGuideView({ guide }: { guide: FormGuideLike | null | undefined }) {
  if (!guide || !guide.name) return <div className="ex ex--loading" aria-hidden />;
  if (guide.found === false) return <div className="ex">No exercise called “{guide.name}” in the catalog.</div>;
  return (
    <article className="form">
      <div className="ex__chips">
        {guide.muscles ? <span className="pill pill--accent">{guide.muscles}</span> : null}
        {guide.equipment ? <span className="pill">{guide.equipment}</span> : null}
      </div>
      {guide.setup ? (
        <p className="form__setup">
          <b>Setup</b> {guide.setup}
        </p>
      ) : null}
      <div className="form__how">
        <MovementSketchView exercise={guide.name} size="lg" />
        {guide.steps?.length ? (
          <ol className="form__steps">
            {guide.steps.map((st, i) => (
              <li key={i}>{st}</li>
            ))}
          </ol>
        ) : null}
      </div>
      {guide.mistakes?.length ? (
        <div className="form__mistakes">
          <h4>Common mistakes</h4>
          <ul>
            {guide.mistakes.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {!guide.hasGuide && guide.description ? <p className="ex__desc">{guide.description}</p> : null}
      {!guide.hasGuide && !guide.description ? <p className="ex__desc">No written guide for this lift yet: the drawing shows how it moves.</p> : null}
      {guide.source ? (
        <p className="ex__src">
          Source: {guide.source}
          {guide.sourceUrl ? (
            <>
              {" "}
              ·{" "}
              <a href={guide.sourceUrl} target="_blank" rel="noreferrer">
                wger catalog entry
              </a>
            </>
          ) : null}
        </p>
      ) : null}
    </article>
  );
}

// ── Home widgets ──

export function WidgetView({ title, subtitle, children }: { title?: string; subtitle?: string | null; children: ReactNode }) {
  return (
    <section className="widget">
      <header className="widget__head">
        <h3 className="widget__title">{title || <span className="skeleton-text" />}</h3>
        {addsToTitle(title, subtitle) ? <span className="widget__sub">{subtitle}</span> : null}
      </header>
      <div className="widget__body">{children}</div>
    </section>
  );
}

/** Several widgets at once: the preview of a "put X on my home page" reply. */
export function WidgetGridView({ children }: { children: ReactNode }) {
  return <div className="widget-grid">{children}</div>;
}

// ── Today (the first widget on home) ──

interface TodayLike {
  day?: string;
  kicker?: string;
  program?: string;
  status?: string;
  needsProgram?: boolean;
  doneSets?: number;
  totalSets?: number;
  estMinutes?: number;
  exercises?: { name: string }[];
}

/** Today's workout with its own Start / Continue button into workout mode; the program builder before a program exists. */
export function TodayCardView({ plan }: { plan: TodayLike | null | undefined }) {
  const trigger = useTriggerAction();
  if (!plan || plan.day === undefined) return <div className="today-card today-card--loading" aria-hidden />;
  if (plan.needsProgram) return <ProgramStart onAsk={(q) => trigger(q)} />;
  const done = plan.status === "done";
  const lifts = plan.exercises ?? [];
  return (
    <div className="home__today">
      <button type="button" className="today-card" onClick={() => (done ? trigger("What should I do today?") : enterWorkoutMode())}>
        <div className="today-card__kicker">{plan.kicker}</div>
        <div className="today-card__title">{plan.day}</div>
        <div className="today-card__meta">
          {lifts.length} lifts · {plan.totalSets} sets · ~{plan.estMinutes} min
        </div>
        <div className="today-card__lifts">
          {lifts
            .slice(0, 3)
            .map((e) => e.name)
            .join(" · ")}
          {lifts.length > 3 ? "…" : ""}
        </div>
        <span className="today-card__cta">
          {done ? "See today’s workout" : n(plan.doneSets) > 0 ? "Continue workout" : "Start workout"}{" "}
          <ArrowUpIcon size={16} style={{ transform: "rotate(90deg)" }} />
        </span>
      </button>
      <div className="home__links">
        {done ? null : (
          <button type="button" className="home__plan" onClick={() => trigger("What should I do today?")}>
            Today’s plan on one screen
          </button>
        )}
        <button type="button" className="home__plan" onClick={() => trigger("Show my program so I can change it")}>
          Your program: {plan.program}
        </button>
      </div>
    </div>
  );
}

// ── Mid-workout change ──

interface AdjustLike {
  sig?: string;
  found?: boolean;
  status?: string;
  statusLabel?: string;
  subtitle?: string;
  changes?: { kind: string; id: string; to?: string; label: string; detail: string }[];
  keptLabel?: string;
  afterLabel?: string;
  warnings?: string[];
}

export function AdjustCardView({ change, onApply, onUndo }: { change: AdjustLike | null | undefined; onApply?: unknown; onUndo?: unknown }) {
  const trigger = useTriggerAction();
  const streaming = useIsStreaming();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!change || change.status === undefined) return <div className="adj adj--loading" aria-hidden />;
  const run = async (label: string, act: unknown) => {
    setBusy(true);
    setError("");
    try {
      await trigger(label, undefined, act as never);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const applied = change.status === "applied";
  return (
    <div className={`adj ${applied ? "is-applied" : ""}`}>
      <div className="adj__status">
        {applied ? <PenTick size={20} /> : null}
        {change.statusLabel}
      </div>
      {change.changes?.length ? (
        <ul className="adj__list">
          {change.changes.map((c) => (
            <li key={`${c.kind}-${c.id}`} className={`adj__item adj__item--${c.kind}`}>
              <MovementSketchView exercise={c.to ?? c.id} size="xs" zoom={false} />
              <span className="adj__text">
                <b>{c.label}</b>
                {c.detail ? <span>{c.detail}</span> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {(change.warnings ?? []).map((w) => (
        <p key={w} className="adj__warn">{w}</p>
      ))}
      <div className="adj__foot">
        {change.keptLabel ? (
          <span className="adj__kept">
            <PenTick size={16} /> {change.keptLabel}
          </span>
        ) : null}
        {change.afterLabel ? <span className="adj__after">After: {change.afterLabel}</span> : null}
      </div>
      {error ? <p className="adj__warn">{error}</p> : null}
      <div className="adj__btns">
        {change.status === "proposed" && onApply ? (
          <button
            type="button"
            className="btn btn--primary"
            disabled={busy || streaming}
            onClick={() => {
              // The card applies the proposal it shows, kept by its signature; an old card says so instead.
              if (!liveProposal(change.sig)) return setError("This change card has expired. Ask again for a fresh one.");
              chooseAdjustment(change.sig);
              run("Apply change", onApply);
            }}
          >
            Apply change
          </button>
        ) : null}
        {applied && onUndo ? (
          <button type="button" className="btn btn--secondary" disabled={busy || streaming} onClick={() => run("Undo change", onUndo)}>
            Undo
          </button>
        ) : null}
      </div>
    </div>
  );
}

// ── Next time ──

interface AdviceLike {
  found?: boolean;
  applied?: boolean;
  appliedLabel?: string;
  lifts?: { id: string; name: string; action: string; actionLabel: string; today: string; target: string; nextLabel: string; reason: string }[];
}

export function AdviceListView({ advice, onApply }: { advice: AdviceLike | null | undefined; onApply?: unknown }) {
  const trigger = useTriggerAction();
  const [busy, setBusy] = useState(false);
  if (!advice || advice.found === undefined) return <div className="sum sum--loading" aria-hidden />;
  if (!advice.found) return <div className="list list--empty">Finish a workout first.</div>;
  return (
    <div className="adv">
      <ul className="adv__list">
        {(advice.lifts ?? []).map((l) => (
          <li key={l.id} className={`adv__row adv__row--${l.action}`}>
            <MovementSketchView exercise={l.id} size="sm" />
            <span className="adv__name">
              <b>{l.name}</b>
              <small>
                {l.target} · today {l.today}
              </small>
            </span>
            <span className="adv__next">
              <em className={`adv__tag adv__tag--${l.action}`}>{l.actionLabel}</em>
              <b>{l.nextLabel}</b>
              <small>{l.reason}</small>
            </span>
          </li>
        ))}
      </ul>
      {advice.applied ? (
        <div className="adv__done">
          <PenTick size={20} /> {advice.appliedLabel}
        </div>
      ) : onApply ? (
        <button
          type="button"
          className="btn btn--primary adv__apply"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await trigger("Apply to my program", undefined, onApply as never);
            } finally {
              setBusy(false);
            }
          }}
        >
          Apply to my program
        </button>
      ) : null}
    </div>
  );
}
