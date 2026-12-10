"use client";

import { useIsStreaming, useTriggerAction } from "@openuidev/react-lang";
import type { ReactNode } from "react";
import { ChevronIcon, HeartPulseIcon, InfoIcon, SparkIcon, TrophyIcon } from "./icons";

const n = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);
const kgFmt = (v: number) => (v >= 10000 ? `${(v / 1000).toFixed(1)}t` : v.toLocaleString("en-US"));

// ── Layout ──

export function ScreenView({ title, subtitle, children }: { title?: string; subtitle?: string | null; children: ReactNode }) {
  return (
    <div className="screen">
      <header className="screen__head">
        {subtitle ? <div className="screen__sub">{subtitle}</div> : null}
        <h1 className="screen__title">{title || <span className="skeleton-text skeleton-text--lg" />}</h1>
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
      <div className="stat__value">{empty ? <span className="skeleton-text" /> : <StatValue value={value} />}</div>
      {hint ? <div className="stat__hint">{hint}</div> : null}
    </div>
  );
}

function StatValue({ value }: { value: unknown }) {
  if (typeof value === "number") return <>{value.toLocaleString("en-US")}</>;
  const text = String(value);
  const m = text.match(/^([+−-]?[\d.,]+)\s(kg|sets|min|reps)$/);
  if (!m) return <>{text}</>;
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
          <span>kg lifted</span>
        </div>
      </div>
      {plan?.lastTime ? <div className="wp__foot">{[plan.focus, plan.lastTime].filter(Boolean).join(" · ")}</div> : null}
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
            <span>{kgFmt(n(s.volumeKg))} kg{s.minutes ? ` · ${s.minutes} min` : ""}</span>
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
  if (!list.length) return <div className="list list--empty">No records yet.</div>;
  return (
    <ul className="list">
      {list.map((r, i) => (
        <li key={i} className="list__item">
          <span className={`list__icon ${r.recent ? "is-recent" : ""}`}>
            <TrophyIcon size={16} />
          </span>
          <div className="list__main">
            <div className="list__title">
              {r.exercise}
              {r.recent ? <span className="tag tag--pr">New</span> : null}
            </div>
            <div className="list__sub">
              {r.topSet} · {r.label}
            </div>
          </div>
          <div className="list__side">
            <b>{r.e1rm} kg</b>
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
          {exercise.bestE1rm ? <div><span>Best e1RM</span> {exercise.bestE1rm} kg</div> : null}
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
