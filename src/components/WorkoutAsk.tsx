"use client";

// "Ask" inside workout mode: the lifter says what changed ("my shoulder hurts", "20 minutes left"),
// the model writes a small card around one plan_adjustment Query, and Apply / Undo run the mutations.
// Logged sets are never part of a change (the tool leaves them out).

import { Renderer } from "@openuidev/react-lang";
import { useRef, useState } from "react";
import { errorMessage, generate } from "@/lib/generate";
import { library } from "@/lib/library";
import { toolProvider } from "@/lib/tools";
import { ArrowUpIcon, CloseIcon } from "./icons";
import { VoiceButton } from "./VoiceButton";

// Said the way people say it between sets (the eval prompts live in docs/, not here).
const IDEAS = ["Running late, need to leave soon", "Someone's on the rack I need", "Left shoulder feels off today"];

export function WorkoutAsk({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState("");
  const [asked, setAsked] = useState("");
  const [program, setProgram] = useState("");
  const [busy, setBusy] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState("");
  const [key, setKey] = useState(0);
  const ctrl = useRef<AbortController | null>(null);

  const ask = async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    ctrl.current?.abort();
    const c = (ctrl.current = new AbortController());
    setAsked(question);
    setText("");
    setProgram("");
    setError("");
    setBusy(true);
    setKey((k) => k + 1);
    try {
      const done = await generate({
        question,
        kind: "adjust",
        signal: c.signal,
        onPartial: setProgram,
        onRetry: () => {
          setRetrying(true);
          setProgram("");
        },
      });
      if (!c.signal.aborted) setProgram(done);
    } catch (err) {
      if (!c.signal.aborted) {
        setProgram("");
        setError(errorMessage(err));
      }
    } finally {
      if (ctrl.current === c) {
        setBusy(false);
        setRetrying(false);
      }
    }
  };

  const close = () => {
    ctrl.current?.abort();
    onClose();
  };

  return (
    <div className="wm-ask" role="dialog" aria-label="Change this workout">
      <div className="wm-ask__head">
        <b>{asked ? <span className="wm-ask__asked">asked: {asked}</span> : "Change this workout"}</b>
        <button type="button" className="wm__icon" onClick={close} aria-label="Close">
          <CloseIcon size={20} />
        </button>
      </div>
      {!asked || error ? (
        <>
          <form
            className="wm-ask__form"
            onSubmit={(e) => {
              e.preventDefault();
              ask(text);
            }}
          >
            <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="What changed? “shoulder feels off”, “have to leave in 15”…" aria-label="What changed" maxLength={300} />
            <VoiceButton disabled={busy} onText={setText} onFinal={ask} />
            <button type="submit" className="btn btn--primary" disabled={!text.trim() || busy} aria-label="Ask">
              <ArrowUpIcon size={18} />
            </button>
          </form>
          <div className="wm-ask__ideas">
            {IDEAS.map((i) => (
              <button key={i} type="button" className="chip" onClick={() => ask(i)} disabled={busy}>
                {i}
              </button>
            ))}
          </div>
        </>
      ) : null}
      {busy ? (
        <div className="stream-status" role="status">
          <span className="stream-status__bar" />
          {retrying ? "That reply didn’t check out. Asking once more…" : "Working out the change…"}
        </div>
      ) : null}
      {error ? <p className="adj__warn">{error}</p> : null}
      {program ? (
        <div className="wm-ask__card">
          <Renderer key={key} library={library} response={program} isStreaming={false} toolProvider={toolProvider}>
            <Renderer.Content style={{ opacity: 1 }} />
          </Renderer>
        </div>
      ) : null}
      {asked && !busy && !error ? (
        <div className="wm-ask__again">
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setAsked("")}>
            Ask something else
          </button>
          <button type="button" className="btn btn--secondary btn--sm" onClick={close}>
            Back to the workout
          </button>
        </div>
      ) : null}
    </div>
  );
}
