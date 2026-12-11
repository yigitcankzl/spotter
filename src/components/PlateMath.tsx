"use client";

// Plates per side, drawn like a margin sketch: the bar's sleeve with each plate in ink, its weight
// under it, and the sentence a training partner would say ("20 kg bar + 20 + 10 + 2.5 each side").

import { plateMath } from "@/lib/plates";
import { fmtNum, useSettings, type Unit } from "@/lib/units";

/** How tall and thick a plate is drawn, by its share of the biggest plate. */
function plateShape(p: number, unit: Unit) {
  const big = unit === "kg" ? 25 : 45;
  const r = Math.min(1, p / big);
  return { h: Math.round(34 + 70 * Math.sqrt(r)), w: Math.round(26 + 10 * r) };
}

export function PlateMathView({ weight, unit: unitProp, title, compact }: { weight: number; unit?: Unit; title?: string; compact?: boolean }) {
  const settings = useSettings();
  const unit = unitProp ?? settings.unit;
  const plan = plateMath(Number(weight) || 0, settings.bar[unit], settings.plates[unit], unit);
  const H = 128;
  const mid = 56;
  const x0 = 58;
  let x = x0;
  const drawn = plan.perSide.map((p) => {
    const s = plateShape(p, unit);
    const out = { p, x, ...s };
    x += s.w + 3;
    return out;
  });
  const W = Math.max(230, x + 34);
  const heavy = unit === "kg" ? 20 : 35;
  const mid2 = 10;
  return (
    <figure className={`plates ${compact ? "plates--compact" : ""}`} aria-label={`${title ? `${title}: ` : ""}${plan.label}`}>
      {title ? <div className="plates__title">{title}</div> : null}
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: W * 1.25 }} role="img" aria-hidden>
        <defs>
          <pattern id="plates-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
            <line x1="0" y1="0" x2="0" y2="6" stroke="var(--ink)" strokeWidth="1.3" />
          </pattern>
        </defs>
        <g filter="url(#ink)" stroke="var(--ink)" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round">
          {/* shaft, collar, sleeve */}
          <path d={`M4 ${mid - 3.5} H40 M4 ${mid + 3.5} H40`} fill="none" />
          <rect x="40" y={mid - 13} width="12" height="26" rx="3" fill="var(--sheet)" />
          <rect x="52" y={mid - 7} width={W - 60} height="14" rx="3" fill="var(--sheet)" />
          {drawn.map((d, i) => (
            <rect
              key={i}
              x={d.x}
              y={mid - d.h / 2}
              width={d.w}
              height={d.h}
              rx="5"
              fill={d.p >= heavy ? "var(--ink)" : d.p >= mid2 ? "url(#plates-hatch)" : "var(--sheet)"}
            />
          ))}
          {drawn.length ? <rect x={x + 1} y={mid - 10} width="8" height="20" rx="2" fill="var(--red-stroke)" stroke="var(--red-stroke)" /> : null}
        </g>
        {drawn.map((d, i) => (
          <text key={i} x={d.x + d.w / 2} y={H - 6} textAnchor="middle" className="plates__num">
            {fmtNum(d.p)}
          </text>
        ))}
        {!drawn.length ? (
          <text x={W / 2 + 20} y={H - 6} textAnchor="middle" className="plates__num plates__num--muted">
            {plan.belowBar ? "no plates" : "empty bar"}
          </text>
        ) : null}
      </svg>
      <figcaption>
        <span className="plates__total">
          {fmtNum(plan.target)} <small>{unit}</small>
        </span>
        <span className="plates__say">{plan.label}</span>
        {plan.short > 0 ? (
          <span className="plates__short">
            Closest is {fmtNum(plan.loaded)} {unit}, {fmtNum(plan.short)} {unit} short with your plates
          </span>
        ) : null}
      </figcaption>
    </figure>
  );
}
