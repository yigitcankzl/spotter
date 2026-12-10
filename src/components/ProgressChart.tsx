"use client";

import { useEffect, useState } from "react";

interface Point {
  date?: string;
  label: string;
  topSet: string;
  e1rm: number;
  topKg?: number;
  isPR?: boolean;
  deload?: boolean;
  day?: string;
}
export interface History {
  found?: boolean;
  exercise?: { name?: string };
  points?: Point[];
  best?: { e1rm: number; topSet: string; label: string } | null;
  latest?: { e1rm: number; topSet: string; label: string } | null;
  summary?: { changeKg: number; changeLabel?: string; trendLabel?: string; prCount?: number } | null;
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function useWidth() {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!el) return;
    setW(Math.round(el.getBoundingClientRect().width));
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, w] as const;
}

export function ProgressChartView({ history, metric }: { history: History | null | undefined; metric?: string | null }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const useTop = metric === "top";
  const points = history?.points ?? [];
  const values = points.map((p) => (useTop ? p.topKg ?? 0 : p.e1rm));
  const name = history?.exercise?.name ?? "";

  if (history && history.found === false && name) {
    return (
      <div className="chart chart--empty">
        <p>No lift called “{name}” in the catalog.</p>
      </div>
    );
  }

  const height = 200;
  const pad = { l: 8, r: 40, t: 16, b: 26 };
  const ready = points.length > 0 && width > 0;
  let lo = 0,
    hi = 1;
  if (points.length) {
    lo = Math.min(...values);
    hi = Math.max(...values);
    const range = Math.max(5, hi - lo);
    lo = Math.floor((lo - range * 0.15) / 5) * 5;
    hi = Math.ceil((hi + range * 0.12) / 5) * 5;
  }
  const iw = Math.max(1, width - pad.l - pad.r);
  const ih = height - pad.t - pad.b;
  // Time scale: a missed week shows as a gap, not as an evenly spaced point.
  const days = points.map((p, i) => (p.date ? Date.parse(p.date) / 86400000 : i * 7));
  const d0 = days[0] ?? 0;
  const span = Math.max(1, (days.at(-1) ?? 1) - d0);
  const x = (i: number) => pad.l + (points.length <= 1 ? iw / 2 : ((days[i] - d0) / span) * iw);
  const y = (v: number) => pad.t + ih - ((v - lo) / (hi - lo || 1)) * ih;
  const ticks = [lo, Math.round((lo + hi) / 2 / 5) * 5, hi];
  const path = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const area = ready ? `${path}L${x(points.length - 1)},${pad.t + ih}L${x(0)},${pad.t + ih}Z` : "";
  const latest = history?.latest;
  const change = history?.summary?.changeKg ?? 0;
  const lastPR = points.reduce((acc, p, i) => (p.isPR ? i : acc), -1);
  const h = hover ?? null;

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    if (!points.length) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    let best = 0;
    points.forEach((_, i) => {
      if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    });
    setHover(best);
  }

  return (
    <div className="chart">
      <div className="chart__head">
        <div>
          <div className="chart__kicker">{useTop ? "Top set weight" : "Estimated 1RM"}{name ? ` · ${name}` : ""}</div>
          <div className="chart__value">
            {latest ? (useTop ? latest.topSet : `${fmt(latest.e1rm)} kg`) : <span className="skeleton-text" />}
          </div>
          {latest ? <div className="chart__sub">Latest top set {latest.topSet} · {latest.label}</div> : null}
        </div>
        {history?.summary ? (
          <div className={`delta ${change > 0 ? "delta--up" : change < 0 ? "delta--down" : ""}`}>
            {change > 0 ? "▲" : change < 0 ? "▼" : "■"} {change > 0 ? "+" : ""}
            {fmt(change)} kg
          </div>
        ) : null}
      </div>

      <div className="chart__plot" ref={ref}>
        {ready ? (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={`${name} ${useTop ? "top set" : "estimated 1RM"} over ${points.length} sessions`}
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
          >
            <defs>
              <linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
              </linearGradient>
            </defs>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={pad.l} x2={pad.l + iw} y1={y(t)} y2={y(t)} className="chart__grid" />
                <text x={width - 4} y={y(t) + 4} textAnchor="end" className="chart__axis">
                  {t}
                </text>
              </g>
            ))}
            <path d={area} fill="url(#chartFill)" />
            <path d={path} fill="none" stroke="var(--accent)" strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" />
            {points.map((p, i) =>
              p.deload ? (
                <circle key={i} cx={x(i)} cy={y(values[i])} r={4} className="chart__deload" />
              ) : p.isPR ? (
                <g key={i}>
                  <circle cx={x(i)} cy={y(values[i])} r={i === lastPR ? 6 : 4.5} className="chart__pr" />
                  {i === lastPR ? (
                    <text x={x(i)} y={y(values[i]) - 12} textAnchor="middle" className="chart__pr-label">
                      PR
                    </text>
                  ) : null}
                </g>
              ) : (
                <circle key={i} cx={x(i)} cy={y(values[i])} r={3} className="chart__dot" />
              ),
            )}
            {[0, Math.floor((points.length - 1) / 2), points.length - 1]
              .filter((v, i, a) => a.indexOf(v) === i)
              .map((i) => (
                <text
                  key={i}
                  x={x(i)}
                  y={height - 6}
                  textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}
                  className="chart__axis"
                >
                  {points[i].label}
                </text>
              ))}
            {h !== null ? (
              <g pointerEvents="none">
                <line x1={x(h)} x2={x(h)} y1={pad.t} y2={pad.t + ih} className="chart__cross" />
                <circle cx={x(h)} cy={y(values[h])} r={6} className="chart__hover-dot" />
              </g>
            ) : null}
          </svg>
        ) : (
          <div className="chart__loading" style={{ height }} />
        )}
        {h !== null && ready ? (
          <div
            className="chart__tip"
            style={{ left: Math.min(Math.max(x(h), 70), width - 70), top: 0 }}
          >
            <strong>{points[h].label}</strong>
            <span>
              {points[h].topSet} · e1RM {fmt(points[h].e1rm)}
            </span>
            {points[h].isPR ? <em className="tip-pr">PR</em> : points[h].deload ? <em>Deload</em> : null}
          </div>
        ) : null}
      </div>
      <div className="chart__legend">
        <span><i className="lg lg--dot" /> Session</span>
        <span><i className="lg lg--pr" /> PR</span>
        {points.some((p) => p.deload) ? <span><i className="lg lg--deload" /> Deload</span> : null}
      </div>
    </div>
  );
}
