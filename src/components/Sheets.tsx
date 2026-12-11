"use client";

// Two notebook pages that open over the app: Settings (units, bar and plates, export) and Import.
// Anything can open them with openSheet(); SpotterApp mounts <SheetsHost /> once.

import { useEffect, useRef, useSyncExternalStore } from "react";
import { download, exportName, toJsonBackup, toStrongCsv } from "@/lib/export";
import { loadDB } from "@/lib/store";
import { BAR_CHOICES, PLATE_SETS, fmtNum, setSettings, useSettings, type Unit } from "@/lib/units";
import { CloseIcon } from "./icons";
import { ImportPanel } from "./ImportSheet";
import { PlateMathView } from "./PlateMath";

type SheetKind = "settings" | "import";
let open: SheetKind | null = null;
const listeners = new Set<() => void>();

export function openSheet(kind: SheetKind | null) {
  open = kind;
  listeners.forEach((l) => l());
}

function useSheet() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => open,
    () => null,
  );
}

export function SheetsHost({ onImported }: { onImported: (buildProgram: boolean) => void }) {
  const kind = useSheet();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (kind && !d.open) d.showModal();
    if (!kind && d.open) d.close();
  }, [kind]);
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={kind === "import" ? "Import from Strong or Hevy" : "Settings"}
      onClose={() => openSheet(null)}
      onClick={(e) => {
        // a tap on the backdrop closes
        if (e.target === e.currentTarget) openSheet(null);
      }}
    >
      {kind ? (
        <div className="sheet__page">
          <header className="sheet__head">
            <h2>{kind === "import" ? "Bring your history" : "Settings"}</h2>
            <button type="button" className="sheet__close" onClick={() => openSheet(null)} aria-label="Close">
              <CloseIcon size={20} />
            </button>
          </header>
          {kind === "import" ? (
            <ImportPanel
              onDone={(build) => {
                openSheet(null);
                onImported(build);
              }}
            />
          ) : (
            <SettingsPanel />
          )}
        </div>
      ) : null}
    </dialog>
  );
}

function SettingsPanel() {
  const s = useSettings();
  const unit = s.unit;
  const have = new Set(s.plates[unit]);
  const togglePlate = (p: number) => {
    const next = have.has(p) ? s.plates[unit].filter((x) => x !== p) : [...s.plates[unit], p];
    setSettings({ plates: { ...s.plates, [unit]: next.sort((a, b) => b - a) } });
  };
  const setBar = (v: number) => setSettings({ bar: { ...s.bar, [unit]: Math.max(0, v) } });
  const db = loadDB();
  const workouts = db.sessions.filter((x) => x.exercises.some((e) => e.sets.some((y) => y.done))).length;
  return (
    <div className="sheet__body">
      <section className="sheet__sec">
        <h3>Units</h3>
        <div className="seg" role="radiogroup" aria-label="Weight unit">
          {(["kg", "lb"] as Unit[]).map((u) => (
            <button key={u} type="button" role="radio" aria-checked={unit === u} className={`seg__opt ${unit === u ? "is-on" : ""}`} onClick={() => setSettings({ unit: u })}>
              {u}
            </button>
          ))}
        </div>
        <p className="sheet__hint">Every screen, stepper and plate count follows this. Your log is kept in kg underneath, so switching never rounds it.</p>
      </section>

      <section className="sheet__sec">
        <h3>Bar and plates</h3>
        <div className="sheet__row">
          <span className="sheet__label">Bar</span>
          <div className="chips">
            {BAR_CHOICES[unit].map((b) => (
              <button key={b} type="button" className={`pchip ${s.bar[unit] === b ? "is-on" : ""}`} aria-pressed={s.bar[unit] === b} onClick={() => setBar(b)}>
                {fmtNum(b)} {unit}
              </button>
            ))}
          </div>
        </div>
        <div className="sheet__row">
          <span className="sheet__label">Plates you have</span>
          <div className="chips">
            {PLATE_SETS[unit].map((p) => (
              <button key={p} type="button" className={`pchip ${have.has(p) ? "is-on" : ""}`} aria-pressed={have.has(p)} onClick={() => togglePlate(p)}>
                {fmtNum(p)}
              </button>
            ))}
          </div>
        </div>
        <PlateMathView weight={unit === "kg" ? 102.5 : 225} title="For example" compact />
      </section>

      <section className="sheet__sec">
        <h3>Your log</h3>
        <p className="sheet__hint">
          {db.demo ? "The demo log" : "Your log"} has {workouts} workouts, stored only in this browser.
        </p>
        <div className="sheet__btns">
          <button type="button" className="btn btn--primary btn--sm" onClick={() => openSheet("import")}>
            Import from Strong or Hevy
          </button>
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => download(exportName("csv"), toStrongCsv(loadDB()), "text/csv")}>
            Download CSV
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => download(exportName("json"), toJsonBackup(loadDB()), "application/json")}>
            JSON backup
          </button>
        </div>
        <p className="sheet__hint sheet__hint--sm">The CSV uses Strong’s column layout with weights in {unit}, so Spotter and other Strong importers can read it back.</p>
      </section>
    </div>
  );
}
