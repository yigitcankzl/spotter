"use client";

import { useEffect, useState } from "react";
import type { SetLoggedEvent } from "../lib/store";
import { TimerIcon } from "./icons";

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, "0")}`;

/** Starts when log_set writes a checked set (the tool emits a "spotter:set" event). */
export function RestTimerView({ seconds }: { seconds?: number | null }) {
  const fallback = typeof seconds === "number" && seconds > 0 ? seconds : 90;
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [total, setTotal] = useState(fallback);
  const [label, setLabel] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    const onSet = (e: Event) => {
      const d = (e as CustomEvent<SetLoggedEvent>).detail;
      if (!d.done) return;
      const len = d.restSec || fallback;
      setTotal(len);
      setEndsAt(Date.now() + len * 1000);
      setLabel(d.exercise);
      setFinished(false);
      setNow(Date.now());
    };
    window.addEventListener("spotter:set", onSet);
    return () => window.removeEventListener("spotter:set", onSet);
  }, [fallback]);

  useEffect(() => {
    if (!endsAt) return;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= endsAt) {
        setEndsAt(null);
        setFinished(true);
        if ("vibrate" in navigator) navigator.vibrate?.([120, 60, 120]);
      }
    }, 250);
    return () => clearInterval(id);
  }, [endsAt]);

  useEffect(() => {
    if (!finished) return;
    const id = setTimeout(() => setFinished(false), 10000);
    return () => clearTimeout(id);
  }, [finished]);

  const left = endsAt ? Math.ceil((endsAt - now) / 1000) : 0;
  const running = endsAt !== null;
  const pct = running ? Math.min(100, Math.max(0, (left / total) * 100)) : 0;

  return (
    <div className={`rest ${running ? "is-running" : finished ? "is-finished" : "is-idle"}`} role="timer" aria-live="polite">
      <div className="rest__bar" style={{ width: `${pct}%` }} />
      <div className="rest__body">
        <TimerIcon size={18} />
        {running ? (
          <>
            <div className="rest__text">
              <span className="rest__time">{mmss(left)}</span>
              <span className="rest__label">
                <span className="rest__kind">Rest · </span>
                {label}
              </span>
            </div>
            <div className="rest__btns">
              <button type="button" onClick={() => setEndsAt((e) => (e ? Math.max(Date.now() + 1000, e - 15000) : e))}>
                −15
              </button>
              <button type="button" onClick={() => { setEndsAt((e) => (e ? e + 15000 : e)); setTotal((t) => t + 15); }}>
                +15
              </button>
              <button type="button" className="rest__skip" onClick={() => { setEndsAt(null); setFinished(false); }}>
                Skip
              </button>
            </div>
          </>
        ) : finished ? (
          <div className="rest__text">
            <span className="rest__time">Go</span>
            <span className="rest__label">Rest over. Next set when ready.</span>
          </div>
        ) : (
          <div className="rest__text">
            <span className="rest__label rest__label--idle">Rest timer starts when you tick a set</span>
          </div>
        )}
      </div>
    </div>
  );
}
