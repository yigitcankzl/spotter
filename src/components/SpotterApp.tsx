"use client";

import { mergeStatements, Renderer, type OpenUIError } from "@openuidev/react-lang";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { library } from "@/lib/library";
import { completeStatements, repairProgram, refreshPlanAfterSwap, dedupeQueries, extractProgram, intentOf, screenTitle } from "@/lib/program-text";
import { loadDB, resetDemo, startFresh, subscribe } from "@/lib/store";
import { homeSummary, toolProvider } from "@/lib/tools";
import { ArrowUpIcon, CloseIcon, DumbbellIcon, PenStar, PinIcon, RefreshIcon } from "./icons";
import { WeekStripView } from "./blocks";
import { enterWorkoutMode, useWorkoutMode, WorkoutModeHost } from "./WorkoutMode";
// Import / units / offline (feat/import): sheets, the kg-lb setting, and the offline note.
import { currentUnit, subscribeSettings, useSettings } from "@/lib/units";
import { openSheet, SheetsHost } from "./Sheets";
import { OFFLINE_NOTE, OfflineBadge } from "./Pwa";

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
  "How's my bench going?",
  "How much did I train this week?",
  "What did I do last time?",
  "What are my PRs?",
  "How do I squat?",
  "My knee hurts, what can I do on leg day?",
];

// The summary that workout mode's Finish opens: a fixed program, no model call.
const SUMMARY_PROGRAM = `root = Screen(sum.screenTitle, sum.subtitle, [card, prs])
sum = Query("workout_summary", {}, {lifts: [], prs: []})
save = Mutation("finish_workout", {})
card = WorkoutSummary(sum, Action([@Run(save), @Run(sum)]))
prs = RecordList(sum.prs)`;

const PINS_KEY = "spotter.pins.v1";
const WELCOME_KEY = "spotter.welcome.v1";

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
    (cb) => {
      const bump = () => {
        ver.current++;
        cb();
      };
      const offDb = subscribe(bump);
      const offUnits = subscribeSettings(bump);
      return () => {
        offDb();
        offUnits();
      };
    },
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
  const { unit } = useSettings();
  // Sets logged in workout mode: re-run the screen's queries when the mode closes or minimises.
  const mode = useWorkoutMode();
  const modeOpen = !!mode && !mode.minimized;
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !modeOpen) setRenderKey((k) => k + 1);
    wasOpen.current = modeOpen;
  }, [modeOpen]);

  useEffect(() => {
    loadDB();
    setPins(loadPins());
    setMounted(true);
    // Development only: render a program from the URL without calling the model.
    if (process.env.NODE_ENV !== "production") {
      const program = new URLSearchParams(window.location.search).get("program");
      if (program) setView({ kind: "screen", question: "[dev] program", program, streamText: "", base: null, streaming: false, pinId: null, error: null });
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
      if (!base) setRenderKey((k) => k + 1);
      setView({ kind: "screen", question: q, program: base ?? "", streamText: "", base, streaming: true, pinId: null, error: null });
      if (!base) mainRef.current?.scrollTo({ top: 0 });

      let raw = "";
      let frame = 0;
      // Render only finished statements, so each Query runs as soon as its line is complete.
      // An edit shows the current screen with the finished part of the patch merged in.
      const flush = () => {
        frame = 0;
        const done = repairProgram(completeStatements(extractProgram(raw)));
        const text = base ? (done ? refreshPlanAfterSwap(mergeStatements(base, done)) : base) : done;
        setView((v) => (v.kind === "screen" && v.streaming ? { ...v, streamText: text } : v));
      };
      try {
        if (navigator.onLine === false) throw new TypeError("offline");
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
        const latest = dedupeQueries(repairProgram(extractProgram(raw)));
        const merged = base ? dedupeQueries(refreshPlanAfterSwap(mergeStatements(base, latest))) : latest;
        if (!/^\s*root\s*=/m.test(merged)) throw new Error("The model didn't return a screen. Try asking again.");
        setView((v) =>
          v.kind === "screen" ? { ...v, program: merged, streamText: "", base: null, streaming: false } : v,
        );
      } catch (err) {
        if (ctrl.signal.aborted) return;
        const message = navigator.onLine === false || err instanceof TypeError ? OFFLINE_NOTE : (err as Error).message;
        setView((v) =>
          v.kind === "screen"
            ? { ...v, streaming: false, program: base ?? "", base: null, streamText: "", error: message }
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

  const openSummary = () => {
    abortRef.current?.abort();
    setErrors([]);
    setView({ kind: "screen", question: "Finish my workout", program: SUMMARY_PROGRAM, streamText: "", base: null, streaming: false, pinId: null, error: null });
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

  const onData = (action: "demo" | "fresh") => {
    const msg =
      action === "demo"
        ? "Reset to the demo log? Sets you logged will be replaced with the demo history."
        : "Start fresh? This empties the log in this browser.";
    if (!confirm(msg)) return;
    if (action === "demo") resetDemo();
    else startFresh();
    // After "Start fresh" the home screen explains the empty log once.
    if (action === "fresh") localStorage.removeItem(WELCOME_KEY);
    else localStorage.setItem(WELCOME_KEY, "1");
    setView({ kind: "home" });
    setRenderKey((k) => k + 1);
  };

  // What the Renderer shows: the finished statements so far while streaming, then the program.
  const shown =
    view.kind === "screen" ? (view.streaming ? view.streamText || view.base || "" : view.program) : "";
  const isEditing = view.kind === "screen" && view.streaming && view.base !== null;
  const hasScreen = view.kind === "screen" && !!view.program && !view.streaming;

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
        {mounted ? <OfflineBadge /> : null}
        {mounted ? <DataControl key={dbVersion} onData={onData} /> : null}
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
            {mounted ? <OfflineBadge /> : null}
            {mounted ? <DataControl key={dbVersion} onData={onData} compact /> : null}
          </div>
        </header>
        {mounted ? <WorkoutModeHost onFinish={openSummary} /> : null}
        {mounted ? (
          <SheetsHost
            onImported={() => {
              localStorage.setItem(WELCOME_KEY, "1");
              setView({ kind: "home" });
              setRenderKey((k) => k + 1);
            }}
          />
        ) : null}
        {pins.length ? (
          <div className="pinrow">
            <PinList pins={pins} activeId={view.kind === "screen" ? view.pinId : null} onOpen={openPin} horizontal />
          </div>
        ) : null}

        <main className="view">
          {view.kind === "home" ? (
            mounted ? <Home key={`${dbVersion}-${renderKey}`} onAsk={(q) => ask(q)} onData={onData} /> : null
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
                  {isEditing ? "Editing this screen…" : shown ? "Building your screen…" : "Thinking about the right screen…"}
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
                    key={`${renderKey}-${unit}`}
                    library={library}
                    response={shown}
                    isStreaming={false}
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
          onSubmit={() => ask(input, intentOf(input, hasScreen))}
          mode={hasScreen && input.trim() ? intentOf(input, true) : null}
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
  // Titles are shown as written now (no uppercase CSS), so keep their case: "Finish Lower B".
  if (shown) return shown;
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

/** The one demo-data control: rail footer on desktop, top bar on phones. */
function DataControl({ onData, compact }: { onData: (a: "demo" | "fresh") => void; compact?: boolean }) {
  const demo = loadDB().demo;
  return (
    <details className={`data ${compact ? "data--compact" : ""}`}>
      <summary>
        <span className={`demo-pill ${demo ? "" : "demo-pill--own"}`}>{demo ? "Demo data" : "Your log"}</span>
        {compact ? null : <span className="data__hint">{demo ? "Sample lifter, in this browser" : "Stored in this browser"}</span>}
      </summary>
      <div className="data__menu">
        <p>
          {demo
            ? "8 weeks of generated history for a sample lifter, stored only in this browser. Sets you log are saved here too."
            : "Your sets are stored only in this browser."}
        </p>
        <button className="btn btn--secondary btn--sm" onClick={() => openSheet("import")}>
          Import from Strong or Hevy
        </button>
        <button className="btn btn--ghost btn--sm" onClick={() => openSheet("settings")}>
          Units, plates &amp; export
        </button>
        <button className="btn btn--ghost btn--sm" onClick={() => onData("fresh")}>
          Start fresh (empty log)
        </button>
        <button className="btn btn--ghost btn--sm" onClick={() => onData("demo")}>
          <RefreshIcon size={14} /> {demo ? "Reset demo data" : "Load demo data"}
        </button>
      </div>
    </details>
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

function Home({ onAsk, onData }: { onAsk: (q: string) => void; onData: (a: "demo" | "fresh") => void }) {
  const { plan, week, records, recentCount, last } = useMemo(() => homeSummary(), []);
  const unitNow = currentUnit();
  const db = loadDB();
  const [welcome, setWelcome] = useState(() => !localStorage.getItem(WELCOME_KEY));
  const dismiss = () => {
    localStorage.setItem(WELCOME_KEY, "1");
    setWelcome(false);
  };
  const hour = new Date().getHours();
  const greet = hour < 5 ? "Up late" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const name = db.demo ? db.lifter.name : "";
  return (
    // Two pages of the notebook on desktop: today on the left, questions and recent entries on the right.
    <div className="home">
      <div className="home__page">
        <div className="home__greet">
          <span>{plan.dateLabel}</span>
          <h1>{name ? `${greet}, ${name}` : greet}</h1>
        </div>
        {welcome ? (
          <div className="welcome" role="note">
            <div className="welcome__title">{db.demo ? "You’re looking at demo data" : "Your log is empty"}</div>
            <p>
              {db.demo
                ? "Spotter comes with 8 weeks of generated history for a sample lifter so every screen has something to show. It lives only in this browser. Ask Spotter anything, bring your own history from Strong or Hevy, or start with an empty log."
                : "Log your first workout from today’s plan, or bring your history from Strong or Hevy. Your sets stay in this browser."}
            </p>
            <div className="welcome__btns">
              <button className="btn btn--primary btn--sm" onClick={dismiss}>
                {db.demo ? "Explore the demo" : "Got it"}
              </button>
              <button className="btn btn--ghost btn--sm" onClick={() => openSheet("import")}>
                Import from Strong or Hevy
              </button>
              {db.demo ? (
                <button className="btn btn--ghost btn--sm" onClick={() => onData("fresh")}>
                  Start fresh
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
        <button className="today-card" onClick={() => (plan.status === "done" ? onAsk("What should I do today?") : enterWorkoutMode())}>
          <div className="today-card__kicker">{plan.scheduledToday ? "Today" : "Next up"}</div>
          <div className="today-card__title">{plan.day}</div>
          <div className="today-card__meta">
            {plan.exercises.length} lifts · {plan.totalSets} sets · ~{plan.estMinutes} min
          </div>
          <div className="today-card__lifts">{plan.exercises.slice(0, 3).map((e) => e.name).join(" · ")}…</div>
          <span className="today-card__cta">
            {plan.status === "done" ? "See today’s workout" : plan.doneSets > 0 ? "Continue workout" : "Start workout"}{" "}
            <ArrowUpIcon size={16} style={{ transform: "rotate(90deg)" }} />
          </span>
        </button>
        {plan.status === "done" ? null : (
          <button className="home__plan" onClick={() => onAsk("What should I do today?")}>
            Or see the whole plan on one screen
          </button>
        )}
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
            <span>{unitNow} lifted</span>
          </div>
        </div>
        <div className="home__strip">
          <WeekStripView week={week} />
        </div>
        {last.found ? (
          <section className="home__block">
            <div className="home__label">Last workout</div>
            <button className="home__entry" onClick={() => onAsk("What did I do last time?")}>
              <span className="home__entry-head">
                <b>{last.title}</b>
                <span>{last.subtitle}</span>
              </span>
              <span className="home__entry-nums">
                {last.setsLabel} · {last.volumeLabel}
              </span>
              <span className="home__entry-lifts">
                {(last.lifts ?? []).slice(0, 3).map((l) => (
                  <span key={l.name}>
                    {l.name} <em>{l.top}</em>
                  </span>
                ))}
              </span>
            </button>
          </section>
        ) : null}
      </div>

      <div className="home__page home__page--right">
        <div className="home__ask">
          <div className="home__label">Ask Spotter</div>
          <div className="home__chips">
            {SUGGESTIONS.map((q) => (
              <button key={q} className="chip chip--lg" onClick={() => onAsk(q)}>
                {q}
              </button>
            ))}
          </div>
        </div>
        {records.length ? (
          <section className="home__block">
            <div className="home__label">Recent records</div>
            <ul className="home__recs">
              {records.map((r) => (
                <li key={r.id}>
                  <button onClick={() => onAsk(`How's my ${r.exercise} going?`)}>
                    <PenStar size={20} />
                    <span className="home__rec-name">
                      {r.exercise}
                      <small>
                        {r.topSet} · {r.label}
                      </small>
                    </span>
                    <b>
                      {r.e1rm} {unitNow}
                    </b>
                  </button>
                </li>
              ))}
            </ul>
            {recentCount > records.length ? (
              <button className="home__more" onClick={() => onAsk("What are my PRs?")}>
                {recentCount - records.length} more in the last 2 weeks
              </button>
            ) : null}
          </section>
        ) : null}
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
  mode,
}: {
  mode: "new" | "edit" | null;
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
        {mode ? (
          <span className={`composer__mode composer__mode--${mode}`} title={mode === "edit" ? "Changes the screen you are on" : "Opens a new screen"}>
            {mode === "edit" ? "Edit screen" : "New screen"}
          </span>
        ) : null}
        <button type="submit" disabled={busy || !value.trim()} aria-label="Send">
          <ArrowUpIcon size={18} />
        </button>
      </form>
    </div>
  );
}
