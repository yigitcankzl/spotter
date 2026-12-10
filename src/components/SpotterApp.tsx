"use client";

import { mergeStatements, Renderer, type OpenUIError } from "@openuidev/react-lang";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { library } from "@/lib/library";
import { dedupeQueries, extractProgram, screenTitle } from "@/lib/program-text";
import { loadDB, resetDemo, subscribe } from "@/lib/store";
import { homeSummary, toolProvider } from "@/lib/tools";
import { LIFT_EXAMPLE, TODAY_EXAMPLE, WEEK_EXAMPLE } from "@/lib/examples";

const LAB: Record<string, string> = { today: TODAY_EXAMPLE, lift: LIFT_EXAMPLE, week: WEEK_EXAMPLE };
import { ArrowUpIcon, CloseIcon, DumbbellIcon, PinIcon, RefreshIcon } from "./icons";

interface Pin {
  id: string;
  title: string;
  question: string;
  program: string;
  createdAt: string;
}

type View =
  | { kind: "home" }
  | {
      kind: "screen";
      question: string;
      /** program on screen: the merged program after the stream ends */
      program: string;
      /** raw text streaming in for this turn */
      streamText: string;
      /** program before an edit (shown while the patch streams) */
      base: string | null;
      streaming: boolean;
      pinId: string | null;
      error: string | null;
    };

const SUGGESTIONS = [
  "What should I do today?",
  "How's my bench going?",
  "How much did I train this week?",
  "What are my PRs?",
  "My knee hurts, what can I do on leg day?",
];

const PINS_KEY = "spotter.pins.v1";

function loadPins(): Pin[] {
  try {
    return JSON.parse(localStorage.getItem(PINS_KEY) ?? "[]");
  } catch {
    return [];
  }
}

function todayLabel() {
  return new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

const useDbVersion = () => {
  const ver = useRef(0);
  return useSyncExternalStore(
    (cb) =>
      subscribe(() => {
        ver.current++;
        cb();
      }),
    () => ver.current,
    () => 0,
  );
};

export default function SpotterApp() {
  const [view, setView] = useState<View>({ kind: "home" });
  const [pins, setPins] = useState<Pin[]>([]);
  const [input, setInput] = useState("");
  const [mounted, setMounted] = useState(false);
  const [renderKey, setRenderKey] = useState(0);
  const [errors, setErrors] = useState<OpenUIError[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const dbVersion = useDbVersion();

  useEffect(() => {
    loadDB();
    setPins(loadPins());
    setMounted(true);
    // Development only: render a prompt example program without calling the model.
    if (process.env.NODE_ENV !== "production") {
      const params = new URLSearchParams(window.location.search);
      const lab = params.get("lab");
      const program = lab ? (LAB[lab] ?? (lab === "raw" ? params.get("program") ?? undefined : undefined)) : undefined;
      if (program) setView({ kind: "screen", question: `[lab] ${lab}`, program, streamText: "", base: null, streaming: false, pinId: null, error: null });
    }
  }, []);

  const savePins = (next: Pin[]) => {
    setPins(next);
    localStorage.setItem(PINS_KEY, JSON.stringify(next));
  };

  const ask = useCallback(
    async (question: string, mode: "new" | "edit" = "new") => {
      const q = question.trim();
      if (!q) return;
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      const base = mode === "edit" && view.kind === "screen" && view.program ? view.program : null;
      setErrors([]);
      setInput("");
      setView({ kind: "screen", question: q, program: base ?? "", streamText: "", base, streaming: true, pinId: null, error: null });
      mainRef.current?.scrollTo({ top: 0 });

      let raw = "";
      let frame = 0;
      const flush = () => {
        frame = 0;
        const text = extractProgram(raw);
        setView((v) => (v.kind === "screen" && v.streaming ? { ...v, streamText: text } : v));
      };
      try {
        const res = await fetch("/api/screen", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question: q, current: base ?? undefined, todayLabel: todayLabel() }),
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body) {
          const msg = (await res.json().catch(() => null))?.error ?? "Something went wrong.";
          throw new Error(msg);
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          raw += decoder.decode(value, { stream: true });
          if (!frame) frame = requestAnimationFrame(flush);
        }
        if (frame) cancelAnimationFrame(frame);
        const latest = dedupeQueries(extractProgram(raw));
        const merged = base ? dedupeQueries(mergeStatements(base, latest)) : latest;
        if (!/^\s*root\s*=/m.test(merged)) throw new Error("The model didn't return a screen. Try asking again.");
        setView((v) =>
          v.kind === "screen" ? { ...v, program: merged, streamText: "", base: null, streaming: false } : v,
        );
      } catch (err) {
        if (ctrl.signal.aborted) return;
        setView((v) =>
          v.kind === "screen"
            ? { ...v, streaming: false, program: base ?? "", base: null, streamText: "", error: (err as Error).message }
            : v,
        );
      }
    },
    [view],
  );

  const openPin = (pin: Pin) => {
    abortRef.current?.abort();
    setErrors([]);
    setView({ kind: "screen", question: pin.question, program: pin.program, streamText: "", base: null, streaming: false, pinId: pin.id, error: null });
    setRenderKey((k) => k + 1);
    mainRef.current?.scrollTo({ top: 0 });
  };

  const pinCurrent = () => {
    if (view.kind !== "screen" || view.streaming || !view.program) return;
    if (view.pinId) {
      savePins(pins.filter((p) => p.id !== view.pinId));
      setView({ ...view, pinId: null });
      return;
    }
    const pin: Pin = {
      id: `pin-${Date.now()}`,
      title: pinTitle(view.program, view.question),
      question: view.question,
      program: view.program,
      createdAt: new Date().toISOString(),
    };
    savePins([pin, ...pins]);
    setView({ ...view, pinId: pin.id });
  };

  const goHome = () => {
    abortRef.current?.abort();
    setView({ kind: "home" });
  };

  const onReset = () => {
    if (!confirm("Reset the demo log? Sets you logged will be replaced with the demo history.")) return;
    resetDemo();
    setRenderKey((k) => k + 1);
  };

  // What the Renderer shows: while an edit streams, keep the old screen; otherwise the stream.
  const shown =
    view.kind === "screen" ? (view.streaming ? (view.base ?? view.streamText) : view.program) : "";
  const isEditing = view.kind === "screen" && view.streaming && view.base !== null;

  const realErrors = errors.filter((e) => e.severity !== "warning");
  const onError = useCallback((errs: OpenUIError[]) => setErrors(errs), []);
  const onAction = useCallback(
    (event: { type: string; humanFriendlyMessage?: string }) => {
      if (event.type === "continue_conversation" && event.humanFriendlyMessage) ask(event.humanFriendlyMessage, "new");
    },
    [ask],
  );

  return (
    <div className="app">
      <aside className="rail">
        <button className="brand" onClick={goHome} aria-label="Spotter home">
          <span className="brand__mark">
            <DumbbellIcon size={18} />
          </span>
          <span className="brand__name">Spotter</span>
        </button>
        <div className="rail__label">Pinned screens</div>
        <PinList pins={pins} activeId={view.kind === "screen" ? view.pinId : null} onOpen={openPin} onRemove={(id) => savePins(pins.filter((p) => p.id !== id))} />
        <div className="rail__spacer" />
        <DemoBadge onReset={onReset} />
        <Attribution />
      </aside>

      <div className="main" ref={mainRef}>
        <header className="topbar">
          <button className="brand brand--mobile" onClick={goHome} aria-label="Spotter home">
            <span className="brand__mark">
              <DumbbellIcon size={16} />
            </span>
            <span className="brand__name">Spotter</span>
          </button>
          <div className="topbar__right">
            <span className="demo-pill" title="This log is generated demo data stored in your browser">
              Demo data
            </span>
            <button className="icon-btn" onClick={onReset} aria-label="Reset demo data" title="Reset demo data">
              <RefreshIcon size={16} />
            </button>
          </div>
        </header>
        {pins.length ? (
          <div className="pinrow">
            <PinList pins={pins} activeId={view.kind === "screen" ? view.pinId : null} onOpen={openPin} horizontal />
          </div>
        ) : null}

        <main className="view">
          {view.kind === "home" ? (
            mounted ? <Home key={dbVersion} onAsk={(q) => ask(q)} /> : null
          ) : (
            <div className="screen-wrap">
              <div className="screen-bar">
                <button className="screen-bar__close" onClick={goHome} aria-label="Close screen">
                  <CloseIcon size={18} />
                </button>
                <div className="screen-bar__q" title={view.question}>
                  {view.question}
                </div>
                <button
                  className={`pin-btn ${view.pinId ? "is-pinned" : ""}`}
                  onClick={pinCurrent}
                  disabled={view.streaming || !view.program}
                  aria-pressed={!!view.pinId}
                >
                  <PinIcon size={16} />
                  {view.pinId ? "Pinned" : "Pin"}
                </button>
              </div>
              {view.streaming ? (
                <div className="stream-status" role="status">
                  <span className="stream-status__bar" />
                  {isEditing ? "Updating this screen…" : shown ? "Building your screen…" : "Thinking about the right screen…"}
                </div>
              ) : null}
              {view.error ? (
                <div className="screen-error">
                  <p>{view.error}</p>
                  <button className="btn btn--secondary" onClick={() => ask(view.question)}>
                    Try again
                  </button>
                </div>
              ) : null}
              {!view.error && !view.streaming && realErrors.length > 0 && !/^\s*root\s*=/m.test(shown) ? (
                <div className="screen-error">
                  <p>That screen didn’t come out right.</p>
                  <button className="btn btn--secondary" onClick={() => ask(view.question)}>
                    Build it again
                  </button>
                </div>
              ) : null}
              {shown ? (
                <div className={`screen-host ${isEditing ? "is-editing" : ""}`}>
                  <Renderer
                    key={`${renderKey}`}
                    library={library}
                    response={shown}
                    isStreaming={view.streaming && !isEditing}
                    toolProvider={toolProvider}
                    onError={onError}
                    onAction={onAction}
                  >
                    <Renderer.Content style={{ opacity: 1 }} />
                    <Renderer.QueryError>
                      <div className="screen-error">
                        <p>Couldn’t load your data for this screen.</p>
                        <Renderer.Retry className="btn btn--secondary">Retry</Renderer.Retry>
                      </div>
                    </Renderer.QueryError>
                  </Renderer>
                  {view.streaming && !isEditing ? <ScreenSkeleton compact /> : null}
                </div>
              ) : view.streaming ? (
                <ScreenSkeleton />
              ) : null}
            </div>
          )}
        </main>

        <Composer
          value={input}
          onChange={setInput}
          onSubmit={() => ask(input, view.kind === "screen" && view.program && !view.streaming ? "edit" : "new")}
          busy={view.kind === "screen" && view.streaming}
          onScreen={view.kind === "screen" && !!view.program}
          suggestions={[]}
          onSuggestion={(q) => ask(q)}
        />
        <footer className="mobile-foot">
          <Attribution />
        </footer>
      </div>
    </div>
  );
}

function pinTitle(program: string, question: string) {
  if (/Query\("get_today_plan"/.test(program)) return "Today's workout";
  const literal = screenTitle(program);
  if (literal) return literal;
  const shown = document.querySelector(".screen-host .screen__title")?.textContent?.trim();
  if (shown) return shown.charAt(0) + shown.slice(1).toLowerCase();
  return question.replace(/\?$/, "");
}

function PinList({
  pins,
  activeId,
  onOpen,
  onRemove,
  horizontal,
}: {
  pins: Pin[];
  activeId: string | null;
  onOpen: (p: Pin) => void;
  onRemove?: (id: string) => void;
  horizontal?: boolean;
}) {
  if (!pins.length) {
    return horizontal ? null : <p className="rail__empty">Pin a screen to keep it here. Pinned screens reopen with fresh numbers, no AI call.</p>;
  }
  return (
    <ul className={horizontal ? "pins pins--row" : "pins"}>
      {pins.map((p) => (
        <li key={p.id}>
          <button className={`pin ${activeId === p.id ? "is-active" : ""}`} onClick={() => onOpen(p)} title={p.question}>
            <PinIcon size={14} />
            <span>{p.title}</span>
          </button>
          {onRemove ? (
            <button className="pin__x" onClick={() => onRemove(p.id)} aria-label={`Unpin ${p.title}`}>
              <CloseIcon size={12} />
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function DemoBadge({ onReset }: { onReset: () => void }) {
  return (
    <div className="demo-box">
      <div className="demo-box__title">
        <span className="demo-pill">Demo data</span>
      </div>
      <p>8 weeks of generated history for a demo lifter, stored only in this browser. Sets you log are saved here too.</p>
      <button className="btn btn--ghost btn--sm" onClick={onReset}>
        <RefreshIcon size={14} /> Reset demo data
      </button>
    </div>
  );
}

function Attribution() {
  return (
    <p className="attrib">
      Exercise data from{" "}
      <a href="https://wger.de" target="_blank" rel="noreferrer">
        wger
      </a>{" "}
      (
      <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">
        CC-BY-SA 4.0
      </a>
      ). Built with OpenUI.
    </p>
  );
}

function Home({ onAsk }: { onAsk: (q: string) => void }) {
  const { plan, week } = useMemo(() => homeSummary(), []);
  const hour = new Date().getHours();
  const greet = hour < 5 ? "Up late" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  return (
    <div className="home">
      <div className="home__greet">
        <span>{plan.dateLabel}</span>
        <h1>{greet}, Alex</h1>
      </div>
      <button className="today-card" onClick={() => onAsk("What should I do today?")}>
        <div className="today-card__kicker">{plan.scheduledToday ? "Today" : "Next up"}</div>
        <div className="today-card__title">{plan.day}</div>
        <div className="today-card__meta">
          {plan.exercises.length} lifts · {plan.totalSets} sets · ~{plan.estMinutes} min
        </div>
        <div className="today-card__lifts">{plan.exercises.slice(0, 3).map((e) => e.name).join(" · ")}…</div>
        <span className="today-card__cta">
          {plan.doneSets > 0 ? "Continue workout" : "Start workout"} <ArrowUpIcon size={16} style={{ transform: "rotate(90deg)" }} />
        </span>
      </button>
      <div className="home__week">
        <div>
          <b>{week.sessionsLabel}</b>
          <span>workouts this week</span>
        </div>
        <div>
          <b>{week.sets}</b>
          <span>sets</span>
        </div>
        <div>
          <b>{week.volumeKg.toLocaleString("en-US")}</b>
          <span>kg lifted</span>
        </div>
      </div>
      <div className="home__label">Ask Spotter</div>
      <div className="home__chips">
        {SUGGESTIONS.slice(1).map((q) => (
          <button key={q} className="chip chip--lg" onClick={() => onAsk(q)}>
            {q}
          </button>
        ))}
      </div>
    </div>
  );
}

function ScreenSkeleton({ compact }: { compact?: boolean }) {
  return (
    <div className="skel" aria-hidden>
      {compact ? null : <div className="skel__line skel__line--sm" />}
      {compact ? null : <div className="skel__line skel__line--lg" />}
      <div className="skel__card" />
      <div className="skel__card skel__card--short" />
    </div>
  );
}

function Composer({
  value,
  onChange,
  onSubmit,
  busy,
  onScreen,
  suggestions,
  onSuggestion,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  busy: boolean;
  onScreen: boolean;
  suggestions: string[];
  onSuggestion: (q: string) => void;
}) {
  return (
    <div className="composer">
      {suggestions.length ? (
        <div className="composer__chips">
          {suggestions.map((q) => (
            <button key={q} className="chip chip--sm" onClick={() => onSuggestion(q)} disabled={busy}>
              {q}
            </button>
          ))}
        </div>
      ) : null}
      <form
        className="composer__bar"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && value.trim()) onSubmit();
        }}
      >
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={onScreen ? "Change this screen or ask something new…" : "Ask Spotter…"}
          aria-label="Ask Spotter"
          maxLength={400}
        />
        <button type="submit" disabled={busy || !value.trim()} aria-label="Send">
          <ArrowUpIcon size={18} />
        </button>
      </form>
    </div>
  );
}
