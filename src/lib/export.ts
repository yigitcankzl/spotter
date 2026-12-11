// Download the log: a Strong-style CSV (Strong's Android layout, which names its weight unit in the
// header, so Spotter or another Strong importer can read it back) and a full JSON backup.

import { getExercise } from "./catalog";
import { pad } from "./dates";
import { loggedDay } from "./import/apply";
import { PROGRAM } from "./program";
import type { DB } from "./types";
import { getSettings, toUnit, type Unit } from "./units";

const STRONG_HEADER = ["Workout #", "Date", "Workout Name", "Duration (sec)", "Exercise Name", "Set Order", "", "Reps", "RPE", "Distance (meters)", "Seconds", "Notes", "Workout Notes"];

const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;

function localStamp(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

const dayName = (key: string) => PROGRAM.find((d) => d.key === key)?.name ?? loggedDay(key)?.name ?? "Workout";

const liftName = (db: DB, id: string) => {
  const custom = db.custom?.find((c) => c.id === id);
  if (custom) return custom.name;
  try {
    return getExercise(id).name;
  } catch {
    return id;
  }
};

/** Done sets of finished (or past) sessions, oldest first, weights in `unit`. */
export function toStrongCsv(db: DB, unit: Unit = getSettings().unit): string {
  const header = STRONG_HEADER.map((h) => (h === "" ? `Weight (${unit === "kg" ? "kg" : "lbs"})` : h));
  const lines = [header.map(q).join(";")];
  const sessions = [...db.sessions].filter((s) => s.exercises.some((e) => e.sets.some((x) => x.done))).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  sessions.forEach((s, i) => {
    const secs = s.finishedAt ? Math.max(0, Math.round((Date.parse(s.finishedAt) - Date.parse(s.startedAt)) / 1000)) : "";
    for (const ex of s.exercises) {
      ex.sets
        .filter((x) => x.done)
        .forEach((set, j) => {
          lines.push(
            [i + 1, localStamp(s.startedAt), dayName(s.dayKey), secs, liftName(db, ex.exerciseId), j + 1, toUnit(set.kg, unit), set.reps, "", "", "", "", s.deload ? "Deload week" : ""]
              .map(q)
              .join(";"),
          );
        });
    }
  });
  return lines.join("\n") + "\n";
}

export function toJsonBackup(db: DB) {
  return JSON.stringify({ app: "Spotter", format: 1, exportedAt: new Date().toISOString(), settings: getSettings(), log: db }, null, 2);
}

export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const exportName = (ext: string) => {
  const d = new Date();
  return `spotter-log-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.${ext}`;
};
