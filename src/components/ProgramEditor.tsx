"use client";

// The program screen: the model writes the program (program_draft), the lifter edits it by tapping
// (each tap runs the edit_program Mutation and refreshes the draft) and saves it as the active program.

import { useIsStreaming, useStateField, useTriggerAction } from "@openuidev/react-lang";
import { useState } from "react";
import { MovementSketchView } from "./MovementSketch";
import { enterWorkoutMode } from "./WorkoutMode";
import { CloseIcon, PenTick, SwapIcon } from "./icons";

interface Lift {
  id: string;
  name: string;
  sets: number;
  reps: number;
  restLabel?: string;
  muscles?: string;
  fits?: boolean;
  startLabel?: string;
  alternatives?: { name: string; why?: string }[];
}
interface Day {
  name: string;
  weekday?: string;
  focus?: string;
  summary?: string;
  lifts?: Lift[];
  addOptions?: { name: string; why?: string }[];
}
interface DraftLike {
  found?: boolean;
  status?: string;
  statusLabel?: string;
  goal?: string;
  warnings?: string[];
  fitted?: string[];
  fitSummary?: string;
  notice?: string;
  days?: Day[];
}
// No "value" key: the binding would unwrap {value} objects to the bare value.
type Edit = { op: "swap" | "remove" | "add" | "sets" | "reps"; day: string; exercise?: string; to?: string; n?: number };

export function ProgramEditorView({ draft, edit, onEdit, onSave }: { draft: DraftLike | null | undefined; edit: unknown; onEdit?: unknown; onSave?: unknown }) {
  const field = useStateField("edit", edit);
  const trigger = useTriggerAction();
  const streaming = useIsStreaming();
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!draft || !draft.days) return <div className="pg pg--loading" aria-hidden />;
  if (!draft.days.length) return <div className="pg">This program has no days yet.</div>;
  const canEdit = !!onEdit && !streaming && !busy;

  async function run(e: Edit, label: string) {
    if (!canEdit) return;
    setBusy(true);
    field.setValue(e as never);
    try {
      await trigger(label, undefined, onEdit as never);
      setOpen(null);
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!onSave || streaming || busy) return;
    setBusy(true);
    try {
      await trigger("Use this program", undefined, onSave as never);
    } finally {
      setBusy(false);
    }
  }
  const active = draft.status === "active";

  return (
    <article className={`pg ${busy ? "is-busy" : ""}`}>
      <div className="pg__status">
        <span className={`tag ${active ? "tag--ok" : "tag--draft"}`}>
          {active ? <PenTick size={16} /> : null}
          {draft.statusLabel}
        </span>
        {draft.goal ? <span className="pg__goal">You asked for: {draft.goal}</span> : null}
      </div>
      {draft.notice ? <p className="pg__notice">{draft.notice}</p> : null}
      {draft.fitted?.length ? (
        <div className="pg__fit">
          <strong>{draft.fitSummary || "Fitted to what you said"}</strong>
          <details>
            <summary>details</summary>
            <ul>
              {draft.fitted.map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          </details>
        </div>
      ) : null}
      {draft.warnings?.length ? (
        <ul className="pg__warn">
          {draft.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      ) : null}
      <div className="pg__days">
        {draft.days.map((d) => (
          <section key={d.name} className="pg__day" aria-label={d.name}>
            <div className="pg__day-head">
              <h3>{d.name}</h3>
              {d.weekday ? <span className="pg__weekday">{d.weekday}</span> : null}
            </div>
            <div className="pg__day-meta">{[d.focus, d.summary].filter(Boolean).join(" · ")}</div>
            <ol className="pg__lifts">
              {(d.lifts ?? []).map((l) => {
                const key = `${d.name}/${l.id}`;
                return (
                  <li key={l.id} className={`pg__lift ${l.fits === false ? "is-off" : ""}`}>
                    <MovementSketchView exercise={l.id} size="sm" />
                    <div className="pg__lift-main">
                      <b>{l.name}</b>
                      <small>{[l.muscles, l.startLabel].filter(Boolean).join(" · ")}</small>
                    </div>
                    <div className="pg__lift-acts">
                      {l.alternatives?.length ? (
                        <button type="button" className={`sl__swap ${open === key ? "is-open" : ""}`} disabled={!canEdit} onClick={() => setOpen(open === key ? null : key)} aria-expanded={open === key}>
                          <SwapIcon size={14} /> Swap
                        </button>
                      ) : null}
                      <button type="button" className="pg__x" disabled={!canEdit} onClick={() => run({ op: "remove", day: d.name, exercise: l.id }, `Remove ${l.name}`)} aria-label={`Remove ${l.name} from ${d.name}`}>
                        <CloseIcon size={16} />
                      </button>
                    </div>
                    <div className="pg__target">
                      <Mini label={`${l.name} sets`} unit="sets" value={l.sets} min={1} max={10} disabled={!canEdit} onChange={(v) => run({ op: "sets", day: d.name, exercise: l.id, n: v }, `${l.name}: ${v} sets`)} />
                      <span aria-hidden>×</span>
                      <Mini label={`${l.name} reps`} unit="reps" value={l.reps} min={1} max={30} disabled={!canEdit} onChange={(v) => run({ op: "reps", day: d.name, exercise: l.id, n: v }, `${l.name}: ${v} reps`)} />
                      {l.restLabel ? <span className="pg__rest">{l.restLabel}</span> : null}
                    </div>
                    {open === key ? (
                      <div className="sl__alts pg__alts" role="group" aria-label={`Swap ${l.name} for`}>
                        {l.alternatives!.map((a) => (
                          <button key={a.name} type="button" className="sl__alt" disabled={!canEdit} onClick={() => run({ op: "swap", day: d.name, exercise: l.id, to: a.name }, `Swap ${l.name} for ${a.name}`)}>
                            <MovementSketchView exercise={a.name} size="xs" zoom={false} />
                            <span className="sl__alt-text">
                              <b>{a.name}</b>
                              {a.why ? <span>{a.why}</span> : null}
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ol>
            {d.addOptions?.length ? (
              <>
                <button type="button" className="sl__add pg__add" disabled={!canEdit} onClick={() => setOpen(open === `${d.name}/+` ? null : `${d.name}/+`)} aria-expanded={open === `${d.name}/+`}>
                  + Add a lift
                </button>
                {open === `${d.name}/+` ? (
                  <div className="sl__alts pg__alts" role="group" aria-label={`Add a lift to ${d.name}`}>
                    {d.addOptions.map((a) => (
                      <button key={a.name} type="button" className="sl__alt" disabled={!canEdit} onClick={() => run({ op: "add", day: d.name, to: a.name }, `Add ${a.name}`)}>
                        <MovementSketchView exercise={a.name} size="xs" zoom={false} />
                        <span className="sl__alt-text">
                          <b>{a.name}</b>
                          {a.why ? <span>{a.why}</span> : null}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </>
            ) : null}
          </section>
        ))}
      </div>
      <div className="pg__save">
        {active ? (
          <button type="button" className="btn btn--primary" onClick={enterWorkoutMode}>
            Start workout
          </button>
        ) : onSave ? (
          <button type="button" className="btn btn--primary" disabled={busy || streaming} onClick={save}>
            Use this program
          </button>
        ) : null}
        <span className="pg__save-note">{active ? "Today’s workout, the weight suggestions and workout mode follow this program." : "Saving makes it your program: today’s workout and workout mode follow it."}</span>
      </div>
    </article>
  );
}

function Mini({ label, unit, value, min, max, disabled, onChange }: { label: string; unit: string; value: number; min: number; max: number; disabled?: boolean; onChange: (v: number) => void }) {
  return (
    <span className="pg__mini">
      <button type="button" disabled={disabled || value <= min} onClick={() => onChange(value - 1)} aria-label={`${label}: one fewer`}>
        −
      </button>
      <b>
        {value}
        <small>{unit}</small>
      </b>
      <button type="button" disabled={disabled || value >= max} onClick={() => onChange(value + 1)} aria-label={`${label}: one more`}>
        +
      </button>
    </span>
  );
}
