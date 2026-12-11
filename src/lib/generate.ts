// One model request from the browser: stream the reply, check it with the guard, retry once.
// Used by screens, home widgets and the change card in workout mode.

import { mergeStatements } from "@openuidev/react-lang";
import { completeStatements, dedupeQueries, extractProgram, guardProgram, refreshPlanAfterSwap, repairProgram, STREAM_ERROR, type GuardKind } from "./program-text";
import { beginProgramRequest, programContext, workoutContext } from "./tools";

/** A reply worth one automatic retry: a provider error mid-stream, a timeout, or a reply the guard rejected. */
export class RetryableError extends Error {}
const REQUEST_MS = 100_000;

export function todayLabel() {
  return new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

export interface GenerateOptions {
  question: string;
  kind?: GuardKind;
  /** the program being changed; the reply is a patch merged into it */
  base?: string | null;
  /** the finished program must match this, or it counts as unusable (e.g. a summary needs WorkoutSummary) */
  require?: { test: RegExp; why: string };
  /** the caller's cancel */
  signal?: AbortSignal;
  /** finished statements so far, already checked and merged */
  onPartial?: (program: string) => void;
  onRetry?: (why: string) => void;
}

// Replies started ahead of time (the summary while the last sets are logged, next time while the summary
// is read), so the screen opens at once. A reply is a program of Queries, so data logged after it was
// written still shows. Each is used once, and only on the day it was asked.
const early = new Map<string, Promise<string>>();
const earlyKey = (o: GenerateOptions) => `${new Date().toDateString()}|${o.kind ?? "screen"}|${o.question.trim()}`;

/** Start a request now and keep its reply for the next generate() with the same question today. */
export function prefetch(o: GenerateOptions) {
  const key = earlyKey(o);
  if (early.has(key) || o.base || (typeof navigator !== "undefined" && navigator.onLine === false)) return;
  const p = fresh({ ...o, onPartial: undefined, onRetry: undefined, signal: undefined });
  early.set(key, p);
  p.catch(() => early.delete(key));
}

export async function generate(o: GenerateOptions): Promise<string> {
  const key = earlyKey(o);
  const ready = !o.base ? early.get(key) : undefined;
  if (ready) {
    early.delete(key);
    try {
      return await ready;
    } catch {
      // the early request failed: ask again now, with the usual retry
    }
  }
  return fresh(o);
}

async function fresh(o: GenerateOptions): Promise<string> {
  const q = o.question.trim();
  const base = o.base ?? "";
  const kind = o.kind ?? "screen";
  beginProgramRequest(base.includes('"program_draft"'));
  const attempt = async (retry?: string) => {
    const ctrl = new AbortController();
    const cancel = () => ctrl.abort();
    o.signal?.addEventListener("abort", cancel);
    let raw = "";
    let frame = 0;
    // Render only finished statements, so each Query runs as soon as its line is complete.
    const flush = () => {
      frame = 0;
      const done = guardProgram(repairProgram(completeStatements(extractProgram(raw))), q, base, false, kind).program;
      o.onPartial?.(base ? (done ? refreshPlanAfterSwap(mergeStatements(base, done)) : base) : done);
    };
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, REQUEST_MS);
    try {
      const res = await fetch("/api/screen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          current: base || undefined,
          todayLabel: todayLabel(),
          program: programContext(q),
          kind,
          workout: kind === "adjust" ? workoutContext() : undefined,
          retry,
        }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.error ?? "Something went wrong.");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        raw += decoder.decode(value, { stream: true });
        if (raw.includes(STREAM_ERROR)) break;
        if (!frame && o.onPartial) frame = requestAnimationFrame(flush);
      }
      if (frame) cancelAnimationFrame(frame);
      if (raw.includes(STREAM_ERROR))
        throw new RetryableError(raw.includes(`${STREAM_ERROR}timeout`) ? "The model took too long to answer." : "The model stopped in the middle of its reply.");
      const checked = guardProgram(dedupeQueries(repairProgram(extractProgram(raw))), q, base, true, kind);
      if (checked.removed.length) console.info("[spotter] removed from the reply:", checked.removed.join("; "));
      if (checked.fatal) throw new RetryableError(checked.fatal);
      const merged = base ? dedupeQueries(refreshPlanAfterSwap(mergeStatements(base, checked.program))) : checked.program;
      if (!/^\s*root\s*=/m.test(merged)) throw new RetryableError("there was no root = Screen(...) statement");
      if (o.require && !o.require.test.test(merged)) throw new RetryableError(o.require.why);
      return merged;
    } catch (err) {
      if (timedOut) throw new RetryableError("The model took too long to answer.");
      throw err;
    } finally {
      clearTimeout(timer);
      o.signal?.removeEventListener("abort", cancel);
    }
  };
  try {
    return await attempt();
  } catch (err) {
    if (o.signal?.aborted || !(err instanceof RetryableError)) throw err;
    // One automatic retry, telling the model what was wrong.
    console.info(`[spotter] retrying once: ${err.message}`);
    o.onRetry?.(err.message);
    return attempt(err.message);
  }
}

/** The message to show for a failed request. */
export function errorMessage(err: unknown) {
  if (err instanceof RetryableError) return `${/^[A-Z]/.test(err.message) ? err.message : "The screen didn’t come out right."} Try again in a moment.`;
  if (err instanceof TypeError) return "Couldn’t reach Spotter’s server. Check the connection and try again.";
  return (err as Error).message;
}
