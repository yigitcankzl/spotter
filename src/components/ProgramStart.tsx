"use client";

// The program builder card: what the Today widget shows while there is no program yet.
// Everything it does is a question for the model (or adopting the sample program, no model).

import { useState } from "react";
import { adoptSampleProgram, historyContext } from "@/lib/tools";

/** The program builder's request after an import: the client sends the log's workouts as context. */
export const FROM_HISTORY = "Build my program from this history";

// Starting points written the way people describe their training (the eval prompts live in docs/).
const BUILDER_IDEAS = [
  { label: "Twice a week, about an hour", q: "I can lift twice a week for about an hour at a regular gym. Build me something simple." },
  { label: "Home gym: rack, bar, bench", q: "Write me a program for my garage gym: squat rack, barbell, plates and a flat bench, 3 days a week." },
  { label: "Get stronger on the big three", q: "I want my squat, bench and deadlift to go up. 4 days a week, I have a full gym and 75 minutes." },
];

export function ProgramStart({ onAsk }: { onAsk: (q: string) => void }) {
  const [text, setText] = useState("");
  const [hasHistory] = useState(() => !!historyContext());
  const submit = () => {
    const t = text.trim();
    if (t) onAsk(/\b(program|routine|split)\b/i.test(t) ? t : `Build me a program: ${t}`);
  };
  return (
    <section className="builder" aria-label="Build your program">
      <div className="today-card__kicker">First step</div>
      <h2 className="builder__title">Your program</h2>
      <p className="builder__lead">Say how you train (days a week, equipment, time) or paste the routine you already follow. Spotter writes it as a program you can edit, then save.</p>
      {hasHistory ? (
        <button type="button" className="btn btn--primary builder__history" onClick={() => onAsk(FROM_HISTORY)}>
          Build my program from this history
        </button>
      ) : null}
      <form
        className="builder__form"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.metaKey || e.ctrlKey) && submit()}
          rows={3}
          maxLength={400}
          placeholder="3 days a week, dumbbells and a bench, 45 minutes"
          aria-label="How you train"
        />
        <button type="submit" className="btn btn--primary" disabled={!text.trim()}>
          Build my program
        </button>
      </form>
      <div className="builder__ideas">
        {BUILDER_IDEAS.map((i) => (
          <button type="button" key={i.label} className="chip" onClick={() => onAsk(i.q)}>
            {i.label}
          </button>
        ))}
      </div>
      <button type="button" className="home__plan" onClick={adoptSampleProgram}>
        Or use the sample upper / lower program
      </button>
    </section>
  );
}
