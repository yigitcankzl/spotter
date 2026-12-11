"use client";

// Import from Strong or Hevy: drop or pick the app's CSV export, check the preview (workouts, dates,
// unit, how each lift was matched), fix any match, then write it into the log. Everything runs in the
// browser: the file is read with File.text() and never leaves the device. A Spotter JSON backup
// can be restored the same way.

import { useMemo, useRef, useState } from "react";
import { CATALOG } from "@/lib/catalog";
import { shortDate } from "@/lib/dates";
import { applyImport, previewImport, type ImportPreview } from "@/lib/import/apply";
import { loadDB, updateDB } from "@/lib/store";
import type { DB } from "@/lib/types";
import { setSettings, type Unit } from "@/lib/units";
import { PenTick } from "./icons";
import { MovementSketchView } from "./MovementSketch";
import { kitFor, sketchSvg } from "@/lib/movements";

type Stage =
  | { kind: "pick"; error?: string }
  | { kind: "preview"; p: ImportPreview; unit: Unit }
  | { kind: "backup"; name: string; db: DB; unit: Unit | null }
  | { kind: "done"; workouts: number; skipped: number; custom: number; range: string; deloads?: number; noProgram?: boolean };

const CATALOG_SORTED = [...CATALOG].sort((a, b) => a.name.localeCompare(b.name));
const fullDate = (iso: string) => `${shortDate(iso)}, ${iso.slice(0, 4)}`;

export function ImportPanel({ onDone }: { onDone: (buildProgram: boolean) => void }) {
  const [stage, setStage] = useState<Stage>({ kind: "pick" });
  const [busy, setBusy] = useState(false);

  async function read(text: string, name: string) {
    try {
      if (/^\s*\{/.test(text)) {
        const json = JSON.parse(text);
        const db = (json?.log ?? json) as DB;
        if (!Array.isArray(db?.sessions)) throw new Error("This JSON isn’t a Spotter backup.");
        setStage({ kind: "backup", name, db, unit: json?.settings?.unit === "lb" ? "lb" : json?.settings?.unit === "kg" ? "kg" : null });
        return;
      }
      const p = previewImport(text, name);
      setStage({ kind: "preview", p, unit: p.unitGuess.unit });
    } catch (e) {
      setStage({ kind: "pick", error: (e as Error).message });
    }
  }

  async function readFile(file: File | undefined | null) {
    if (!file) return;
    setBusy(true);
    try {
      await read(await file.text(), file.name);
    } finally {
      setBusy(false);
    }
  }

  async function sample(name: string) {
    setBusy(true);
    try {
      const res = await fetch(`/samples/${name}`);
      if (!res.ok) throw new Error("Couldn’t load the sample file.");
      await read(await res.text(), name);
    } catch (e) {
      setStage({ kind: "pick", error: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  if (stage.kind === "pick") return <Pick error={stage.error} busy={busy} onFile={readFile} onSample={sample} />;
  if (stage.kind === "done") {
    return (
      <div className="sheet__body imp-done">
        <PenTick size={46} />
        <h3>{stage.workouts} workouts imported</h3>
        <p className="sheet__hint">
          {stage.range}
          {stage.skipped ? ` · ${stage.skipped} already in your log` : ""}
          {stage.custom ? ` · ${stage.custom} lift${stage.custom > 1 ? "s" : ""} kept as your own` : ""}
        </p>
        <p className="sheet__hint">History, records, charts and the weights Spotter suggests now come from your log.</p>
        {stage.deloads ? <p className="sheet__hint">{stage.deloads} light workout{stage.deloads > 1 ? "s" : ""} marked as deload, so charts skip {stage.deloads > 1 ? "them" : "it"}.</p> : null}
        {stage.noProgram ? (
          <>
            <p className="sheet__hint">Today’s plan comes from a program. Spotter can write one from the workouts you just imported.</p>
            <button type="button" className="btn btn--primary" onClick={() => onDone(true)}>
              Build my program from this history
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => onDone(false)}>
              See my log first
            </button>
          </>
        ) : (
          <button type="button" className="btn btn--primary" onClick={() => onDone(false)}>
            See my log
          </button>
        )}
      </div>
    );
  }
  if (stage.kind === "backup") {
    const n = stage.db.sessions.length;
    return (
      <div className="sheet__body">
        <p className="imp-file">
          <span className="imp-src">Spotter backup</span> {stage.name}
        </p>
        <p className="sheet__hint">
          {n} workouts. Restoring replaces the log in this browser{stage.unit ? ` and shows weights in ${stage.unit}` : ""}.
        </p>
        <div className="sheet__btns">
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => {
              updateDB((db) => {
                Object.assign(db, { ...stage.db, version: 1 });
              });
              if (stage.unit) setSettings({ unit: stage.unit });
              const dates = stage.db.sessions.map((s) => s.date).sort();
              setStage({ kind: "done", workouts: n, skipped: 0, custom: 0, range: dates.length ? `${fullDate(dates[0])} – ${fullDate(dates.at(-1)!)}` : "" });
            }}
          >
            Restore {n} workouts
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setStage({ kind: "pick" })}>
            Pick another file
          </button>
        </div>
      </div>
    );
  }
  return <Preview stage={stage} setStage={setStage} />;
}

function Pick({ error, busy, onFile, onSample }: { error?: string; busy: boolean; onFile: (f: File | null | undefined) => void; onSample: (n: string) => void }) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="sheet__body">
      <p className="sheet__lead">Your Strong or Hevy history becomes your Spotter log: every workout, set and record, ready for charts and suggestions.</p>
      <label
        className={`drop ${over ? "is-over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          onFile(e.dataTransfer.files?.[0]);
        }}
      >
        <input ref={input} type="file" accept=".csv,.json,text/csv,application/json" className="drop__input" onChange={(e) => onFile(e.target.files?.[0])} />
        <span className="drop__title">{busy ? "Reading…" : "Drop your export here"}</span>
        <span className="drop__or">or</span>
        <span className="btn btn--secondary btn--sm drop__btn">Choose a file</span>
        <span className="drop__note">Read on this device. Nothing is uploaded.</span>
      </label>
      {error ? (
        <p className="imp-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="imp-how">
        <div>
          <b>Strong</b>
          <span>In the app’s settings, export your workout data. You get a .csv file.</span>
        </div>
        <div>
          <b>Hevy</b>
          <span>In the app’s settings, export your workouts. You get workout_data.csv.</span>
        </div>
      </div>
      <p className="sheet__hint sheet__hint--sm">
        No export at hand? Try a sample:{" "}
        <button type="button" className="linkish" onClick={() => onSample("strong-sample.csv")}>
          Strong, kg
        </button>{" "}
        ·{" "}
        <button type="button" className="linkish" onClick={() => onSample("hevy-sample.csv")}>
          Hevy, lb
        </button>
      </p>
    </div>
  );
}

const HOW_LABEL = { exact: "Matched", alias: "Matched", fuzzy: "Close match, check it", none: "New lift" } as const;

function Preview({ stage, setStage }: { stage: Extract<Stage, { kind: "preview" }>; setStage: (s: Stage) => void }) {
  const { p, unit } = stage;
  const db = loadDB();
  const [, force] = useState(0);
  // Lifts that need a look first, then the rest by how often they were trained.
  const lifts = useMemo(() => {
    const rank = (h: string) => (h === "none" ? 0 : h === "fuzzy" ? 1 : 2);
    return [...p.lifts].sort((a, b) => rank(a.match.how) - rank(b.match.how) || b.sets - a.sets);
  }, [p]);
  const look = p.lifts.filter((l) => l.match.how === "fuzzy" || l.match.how === "none").length;
  const custom = p.lifts.filter((l) => !l.chosen).length;
  const sk = p.file.skipped;
  const left = [sk.warmup ? `${sk.warmup} warm-up sets` : "", sk.timed ? `${sk.timed} timed or cardio sets` : ""].filter(Boolean);
  // A heavy set from the file, shown in the chosen unit so a wrong guess is easy to spot.
  const example = useMemo(() => {
    for (const id of ["back-squat", "bench-press", "deadlift"]) {
      const l = p.lifts.find((x) => x.match.id === id);
      if (!l) continue;
      const sets = p.file.workouts.flatMap((w) => w.exercises.filter((e) => e.name === l.name).flatMap((e) => e.sets));
      const top = sets.reduce((a, b) => (b.weight > a.weight ? b : a));
      return { name: l.name.replace(/\s*\(.*\)$/, ""), weight: top.weight, reps: top.reps };
    }
    return null;
  }, [p]);

  const run = (mode: "replace" | "merge") => {
    if (mode === "replace" && !db.demo && !confirm(`Replace your log (${db.sessions.length} workouts) with this import?`)) return;
    const res = applyImport(p, unit, mode);
    setSettings({ unit });
    setStage({
      kind: "done",
      workouts: res.added,
      skipped: res.skipped,
      custom: res.custom,
      range: `${fullDate(p.firstDate)} – ${fullDate(p.lastDate)}`,
      deloads: res.deloads,
      noProgram: !loadDB().program,
    });
  };

  return (
    <div className="sheet__body">
      <p className="imp-file">
        <span className="imp-src">{p.file.format}</span> {p.fileName}
      </p>
      <div className="imp-stats">
        <div>
          <b>{p.sessions}</b>
          <span>workouts</span>
        </div>
        <div>
          <b>{p.sets.toLocaleString("en-US")}</b>
          <span>sets</span>
        </div>
        <div>
          <b className="imp-range">
            {shortDate(p.firstDate)} – {shortDate(p.lastDate)}
          </b>
          <span>
            {p.firstDate.slice(0, 4) === p.lastDate.slice(0, 4) ? p.lastDate.slice(0, 4) : `${p.firstDate.slice(0, 4)} – ${p.lastDate.slice(0, 4)}`}
          </span>
        </div>
      </div>

      <section className="sheet__sec">
        <div className="sheet__row">
          <span className="sheet__label">Weights in</span>
          <div className="seg seg--sm" role="radiogroup" aria-label="Weights in this file">
            {(["kg", "lb"] as Unit[]).map((u) => (
              <button key={u} type="button" role="radio" aria-checked={unit === u} className={`seg__opt ${unit === u ? "is-on" : ""}`} onClick={() => setStage({ ...stage, unit: u })}>
                {u}
              </button>
            ))}
          </div>
        </div>
        <p className="sheet__hint sheet__hint--sm">
          {p.unitGuess.why}.{example ? ` Heaviest ${example.name}: ${example.weight} ${unit} × ${example.reps}.` : ""}
          {p.unitGuess.sure ? "" : " The file doesn’t name its unit, so check it."}
        </p>
        {left.length ? <p className="sheet__hint sheet__hint--sm">Left out: {left.join(" and ")}. Spotter logs weight × reps.</p> : null}
      </section>

      <section className="sheet__sec">
        <h3>
          {p.lifts.length} lifts
          {look ? <span className="imp-look"> · {look} to check</span> : null}
        </h3>
        <ul className="imp-lifts">
          {lifts.map((l) => {
            const how = l.chosen === l.match.id ? l.match.how : l.chosen ? "exact" : "none";
            return (
              <li key={l.name} className={`imp-lift imp-lift--${how}`}>
                {l.chosen ? <MovementSketchView exercise={l.chosen} size="xs" zoom={false} /> : <GenericSketch />}
                <div className="imp-lift__text">
                  <span className="imp-lift__from" title={l.name}>
                    {l.name}
                  </span>
                  <select
                    aria-label={`Spotter lift for ${l.name}`}
                    value={l.chosen ?? ""}
                    onChange={(e) => {
                      l.chosen = e.target.value || null;
                      force((n) => n + 1);
                    }}
                  >
                    <option value="">Keep as its own lift</option>
                    {CATALOG_SORTED.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="imp-lift__side">
                  <span className={`imp-badge imp-badge--${how}`}>{l.chosen !== l.match.id && l.chosen ? "Your pick" : HOW_LABEL[how]}</span>
                  <small>{l.sets} sets</small>
                </div>
              </li>
            );
          })}
        </ul>
        {custom ? <p className="sheet__hint sheet__hint--sm">Lifts kept as their own get a plain sketch and no muscle groups; their history, records and charts work like any other.</p> : null}
      </section>

      <div className="sheet__foot">
        {db.demo ? (
          <button type="button" className="btn btn--primary" onClick={() => run("replace")}>
            Replace demo with {p.sessions} workouts
          </button>
        ) : (
          <>
            <button type="button" className="btn btn--primary" onClick={() => run("merge")}>
              Add {p.sessions} workouts to my log
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => run("replace")}>
              Replace my log instead
            </button>
          </>
        )}
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setStage({ kind: "pick" })}>
          Pick another file
        </button>
      </div>
    </div>
  );
}

/** The plain figure a lift outside the catalog gets. */
function GenericSketch() {
  return (
    <span className="sk sk--xs" style={{ ["--sk-size" as string]: "38px" }}>
      <span style={{ display: "block", width: "100%", height: "100%" }} dangerouslySetInnerHTML={{ __html: sketchSvg("generic", kitFor([]), "ghost", "") }} />
    </span>
  );
}
