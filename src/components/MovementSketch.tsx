"use client";

import { memo, useId } from "react";
import { resolveExercise } from "@/lib/catalog";
import { kitFor, sketchSvg } from "@/lib/movements";
import { CloseIcon } from "./icons";

const SIZES = { xs: 38, sm: 48, md: 72, lg: 200 } as const;

/**
 * An ink doodle of how a lift moves: loops between the start and end pose, or (with reduced motion)
 * a still strip of both. Small ones open a large copy in a popover when tapped.
 */
// Memoised: React 19 re-sets innerHTML whenever a parent re-renders (the __html object is new), which
// restarts the SMIL animation. Workout mode re-renders every 250 ms for its clock.
export const MovementSketchView = memo(function MovementSketchView({ exercise, size = "sm", zoom = true }: { exercise: string | null | undefined; size?: keyof typeof SIZES; zoom?: boolean }) {
  const popId = useId();
  const ex = exercise ? resolveExercise(exercise) : null;
  if (!ex) return null;
  const kit = kitFor(ex.equipment);
  const label = `How ${ex.name} moves`;
  const art = (s: keyof typeof SIZES, alt: boolean) => (
    <span className={`sk sk--${s}`} style={{ ["--sk-size" as string]: `${SIZES[s]}px` }}>
      <span className="sk__anim" dangerouslySetInnerHTML={{ __html: sketchSvg(ex.sketch, kit, "anim", alt ? label : "") }} />
      <span
        className="sk__strip"
        dangerouslySetInnerHTML={{
          __html: s === "lg" ? sketchSvg(ex.sketch, kit, "start", alt ? `${ex.name}, start` : "") + sketchSvg(ex.sketch, kit, "end", alt ? `${ex.name}, end` : "") : sketchSvg(ex.sketch, kit, "ghost", alt ? label : ""),
        }}
      />
    </span>
  );
  if (!zoom || size === "lg") return art(size, true);
  return (
    <>
      <button type="button" className="sk-btn" popoverTarget={popId} aria-label={`Show how ${ex.name} moves`}>
        {art(size, false)}
      </button>
      <div id={popId} popover="auto" className="sk-pop">
        <div className="sk-pop__head">
          <b>{ex.name}</b>
          <button type="button" className="sk-pop__close" popoverTarget={popId} popoverTargetAction="hide" aria-label="Close">
            <CloseIcon size={18} />
          </button>
        </div>
        {art("lg", true)}
      </div>
    </>
  );
});
