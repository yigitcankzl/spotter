"use client";

import { Renderer, type OpenUIError } from "@openuidev/react-lang";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { library } from "@/lib/library";
import { screenTitle, splitWidgets, toScreen, toWidget } from "@/lib/program-text";
import { errorMessage, generate } from "@/lib/generate";
import { HOME_REQUEST, loadWidgets, resetWidgets, saveWidgets, type HomeWidget } from "@/lib/home-widgets";
import { loadDB, resetDemo, startFresh, storageProblem, subscribe } from "@/lib/store";
import { adoptSampleProgram, historyContext, homeSummary, toolProvider } from "@/lib/tools";
import { ArrowUpIcon, BackIcon, CloseIcon, DumbbellIcon, PencilIcon, PinIcon, PlusIcon, RefreshIcon } from "./icons";
import { WorkoutAsk } from "./WorkoutAsk";
import { enterWorkoutMode, useWorkoutMode, WorkoutModeHost } from "./WorkoutMode";
// Import / units / offline (feat/import): sheets, the kg-lb setting, and the offline note.
import { subscribeSettings, useSettings } from "@/lib/units";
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
      /** the model is being asked a second time after an unusable reply */
      retrying?: boolean;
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
  "Put my squat chart on my home page",
];

// Workout mode's Finish asks the model for the summary screen. This fixed program is the fallback
// when that reply fails or doesn't contain the summary.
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

const SUMMARY_REQUIRED = { test: /\bWorkoutSummary\(/, why: "a finish screen needs WorkoutSummary(sum, saveAction) over the workout_summary Query" };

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
  const [widgets, setWidgets] = useState<HomeWidget[]>([]);
  /** widgets just added by a "put X on my home page" reply, highlighted once */
  const [fresh, setFresh] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [changing, setChanging] = useState(false);
  const [change, setChange] = useState("");
  const [mounted, setMounted] = useState(false);
  const [renderKey, setRenderKey] = useState(0);
  const [errors, setErrors] = useState<OpenUIError[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const requestRef = useRef(0);
  /** Stop a reply in flight; its late result is ignored. */
  const cancelAsk = () => {
    requestRef.current++;
    abortRef.current?.abort();
  };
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
    const db = loadDB();
    setPins(loadPins());
    setWidgets(loadWidgets(db.demo));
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

  /** Ask for a screen (or a patch of the open one). A home-page request becomes widgets on home. */
  const ask = useCallback(
    async (question: string, mode: "new" | "edit" = "new", opts: { fallback?: string; require?: { test: RegExp; why: string } } = {}) => {
      const q = question.trim();
      if (!q) return;
      setChanging(false);
      abortRef.current?.abort();
      const ctrl = (abortRef.current = new AbortController());
      const id = ++requestRef.current;
      const stale = () => requestRef.current !== id;
      const base = mode === "edit" && view.kind === "screen" && view.program ? view.program : null;
      const kind = !base && HOME_REQUEST.test(q) ? "widget" : "screen";
      setErrors([]);
      setInput("");
      if (!base) setRenderKey((k) => k + 1);
      setView({ kind: "screen", question: q, program: base ?? "", streamText: "", base, streaming: true, pinId: null, error: null });
      if (!base) mainRef.current?.scrollTo({ top: 0 });
      try {
        if (navigator.onLine === false) throw new TypeError("offline");
        const program = await generate({
          question: q,
          kind,
          base,
          require: opts.require,
          signal: ctrl.signal,
          onPartial: (text) => !stale() && setView((v) => (v.kind === "screen" && v.streaming ? { ...v, streamText: text } : v)),
          // The half-built screen is cleared while the model is asked once more.
          onRetry: () => !stale() && setView((v) => (v.kind === "screen" ? { ...v, streamText: "", retrying: true } : v)),
        });
        if (stale()) return;
        if (kind === "widget") {
          // Each widget of the reply goes on home as its own program; home opens with them first.
          const added = splitWidgets(program).map((p, i) => ({ id: `w-${Date.now().toString(36)}-${i}`, question: q, program: p }));
          if (added.length) {
            setFresh(added.map((w) => w.id));
            setWidgets((list) => {
              const next = [...added, ...list];
              saveWidgets(next);
              return next;
            });
            setView({ kind: "home" });
            mainRef.current?.scrollTo({ top: 0 });
            return;
          }
        }
        setView((v) => (v.kind === "screen" ? { ...v, program, streamText: "", base: null, streaming: false, retrying: false } : v));
      } catch (err) {
        if (stale()) return;
        if (opts.fallback) {
          console.info(`[spotter] using the fixed screen: ${(err as Error).message}`);
          setView((v) => (v.kind === "screen" ? { ...v, program: opts.fallback!, streamText: "", base: null, streaming: false, retrying: false } : v));
          return;
        }
        const msg = navigator.onLine === false ? OFFLINE_NOTE : errorMessage(err);
        setView((v) =>
          v.kind === "screen"
            ? { ...v, streaming: false, retrying: false, program: base ?? "", base: null, streamText: "", error: msg }
            : v,
        );
      }
    },
    [view],
  );

  const openPin = (pin: Pin) => {
    cancelAsk();
    setErrors([]);
    setView({ kind: "screen", question: pin.question, program: pin.program, streamText: "", base: null, streaming: false, pinId: pin.id, error: null });
    setRenderKey((k) => k + 1);
    mainRef.current?.scrollTo({ top: 0 });
  };

  // The summary is written by the model like any screen; the fixed program covers a failed reply.
  const openSummary = () => ask("Finish my workout", "new", { fallback: SUMMARY_PROGRAM, require: SUMMARY_REQUIRED });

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

  const saveHome = (next: HomeWidget[]) => {
    setWidgets(next);
    saveWidgets(next);
  };
  const addPinToHome = (pin: Pin) => saveHome([{ id: `w-${Date.now().toString(36)}`, question: pin.question, program: toWidget(pin.program) }, ...widgets]);
  const openWidget = (w: HomeWidget) => {
    cancelAsk();
    setErrors([]);
    setView({ kind: "screen", question: w.question, program: toScreen(w.program), streamText: "", base: null, streaming: false, pinId: null, error: null });
    setRenderKey((k) => k + 1);
    mainRef.current?.scrollTo({ top: 0 });
  };

  const goHome = () => {
    cancelAsk();
    setView({ kind: "home" });
    mainRef.current?.scrollTo({ top: 0 });
  };

  const onData = (action: "demo" | "fresh") => {
    const msg =
      action === "demo"
        ? "Reset to the demo log? Sets you logged will be replaced with the demo history."
        : "Start fresh? This empties the log in this browser.";
    if (!confirm(msg)) return;
    if (action === "demo") resetDemo();
    else startFresh();
    resetWidgets(action === "demo");
    setWidgets(loadWidgets(action === "demo"));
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
      if (event.type !== "continue_conversation" || !event.humanFriendlyMessage) return;
      // The Finish button on a workout screen gets the same summary as workout mode's Finish.
      if (/^finish my workout$/i.test(event.humanFriendlyMessage)) openSummary();
      else ask(event.humanFriendlyMessage, "new");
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
        {mounted && storageProblem() ? (
          <div className="storage-warn" role="alert">
            This browser isn’t saving your log (storage is full or blocked). What you log now is lost when the tab closes.
          </div>
        ) : null}
        {mounted ? <WorkoutModeHost onFinish={openSummary} askPanel={(close) => <WorkoutAsk onClose={close} />} /> : null}
        {mounted ? (
          <SheetsHost
            onImported={(build) => {
              localStorage.setItem(WELCOME_KEY, "1");
              setRenderKey((k) => k + 1);
              if (build) ask(FROM_HISTORY);
              else setView({ kind: "home" });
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
            mounted ? (
              <Home
                key={`${dbVersion}-${renderKey}`}
                onAsk={(q) => ask(q)}
                onData={onData}
                widgets={widgets}
                fresh={fresh}
                onWidgets={saveHome}
                onOpenWidget={openWidget}
                pins={pins}
                onAddPin={addPinToHome}
              />
            ) : null
          ) : (
            <div className="screen-wrap">
              <div className="screen-bar">
                <button className="screen-bar__close" onClick={goHome} aria-label="Close screen">
                  <CloseIcon size={18} />
                </button>
                <div className="screen-bar__q" title={view.question}>
                  <span>asked:</span> {view.question}
                </div>
                <button
                  className={`pin-btn screen-bar__change ${changing ? "is-open" : ""}`}
                  onClick={() => setChanging((c) => !c)}
                  disabled={!hasScreen}
                  aria-expanded={changing}
                >
                  <PencilIcon size={16} />
                  <span className="screen-bar__change-long">Change this screen</span>
                  <span className="screen-bar__change-short">Change</span>
                </button>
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
              {changing && hasScreen ? (
                <form
                  className="change-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!change.trim()) return;
                    ask(change, "edit");
                    setChange("");
                    setChanging(false);
                  }}
                >
                  <input
                    autoFocus
                    value={change}
                    onChange={(e) => setChange(e.target.value)}
                    onKeyDown={(e) => e.key === "Escape" && setChanging(false)}
                    placeholder="What should change? “show 8 weeks”, “swap bench”…"
                    aria-label="Change this screen"
                    maxLength={400}
                  />
                  <button type="submit" className="btn btn--primary btn--sm" disabled={!change.trim()}>
                    Change
                  </button>
                </form>
              ) : null}
              {view.streaming ? (
                <div className="stream-status" role="status">
                  <span className="stream-status__bar" />
                  {view.retrying
                    ? "That reply didn’t check out. Asking once more…"
                    : isEditing
                      ? "Changing this screen…"
                      : shown
                        ? "Building your screen…"
                        : "Thinking about the right screen…"}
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

        <Composer value={input} onChange={setInput} onSubmit={() => ask(input)} busy={view.kind === "screen" && view.streaming} />
        <footer className="mobile-foot">
          <Attribution />
        </footer>
      </div>
    </div>
  );
}

function pinTitle(program: string, question: string) {
  if (/Query\("get_today_plan"/.test(program)) return "Today's workout";
  const programName = program.match(/Query\("program_draft",\s*\{\s*name:\s*"([^"]{1,40})"/)?.[1];
  if (programName) return programName;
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

function Home({
  onAsk,
  onData,
  widgets,
  fresh,
  onWidgets,
  onOpenWidget,
  pins,
  onAddPin,
}: {
  onAsk: (q: string) => void;
  onData: (a: "demo" | "fresh") => void;
  widgets: HomeWidget[];
  fresh: string[];
  onWidgets: (next: HomeWidget[]) => void;
  onOpenWidget: (w: HomeWidget) => void;
  pins: Pin[];
  onAddPin: (p: Pin) => void;
}) {
  const { plan } = useMemo(() => homeSummary(), []);
  const db = loadDB();
  const [welcome, setWelcome] = useState(() => !localStorage.getItem(WELCOME_KEY));
  const dismiss = () => {
    localStorage.setItem(WELCOME_KEY, "1");
    setWelcome(false);
  };
  const hour = new Date().getHours();
  const greet = hour < 5 ? "Up late" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const name = db.demo ? db.lifter.name : "";
  const onHome = new Set(widgets.map((w) => w.question));
  const addable = pins.filter((p) => !onHome.has(p.question)).slice(0, 4);
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= widgets.length) return;
    const next = [...widgets];
    [next[i], next[j]] = [next[j], next[i]];
    onWidgets(next);
  };
  return (
    // Written by hand: the greeting and today's card. Everything under it is the lifter's widgets.
    <div className="home home--widgets">
      <div className="home__top">
        <div className="home__lead">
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
                  : "Start with your program: describe how you train and Spotter writes it as a screen you can edit. Or bring your history from Strong or Hevy. Your sets stay in this browser."}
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
        </div>
        {plan.needsProgram ? (
          <ProgramStart onAsk={onAsk} />
        ) : (
          <div className="home__today">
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
            <div className="home__links">
              {plan.status === "done" ? null : (
                <button className="home__plan" onClick={() => onAsk("What should I do today?")}>
                  Today’s plan on one screen
                </button>
              )}
              <button className="home__plan" onClick={() => onAsk("Show my program so I can change it")}>
                Your program: {plan.program}
              </button>
            </div>
          </div>
        )}
      </div>

      <section className="home__widgets" aria-label="Your home widgets">
        {widgets.length ? (
          <div className="widget-grid">
            {widgets.map((w, i) => (
              <WidgetTile
                key={w.id}
                widget={w}
                isNew={fresh.includes(w.id)}
                first={i === 0}
                last={i === widgets.length - 1}
                onMove={(d) => move(i, d)}
                onRemove={() => onWidgets(widgets.filter((x) => x.id !== w.id))}
                onChange={(program) => onWidgets(widgets.map((x) => (x.id === w.id ? { ...x, program } : x)))}
                onOpen={() => onOpenWidget(w)}
                onAsk={onAsk}
              />
            ))}
          </div>
        ) : (
          <p className="home__empty">Your home page is yours: ask “Put my squat chart on my home page”, or add a pinned screen.</p>
        )}
        {addable.length ? (
          <div className="home__addpins">
            <span>Add a pinned screen:</span>
            {addable.map((p) => (
              <button key={p.id} className="chip" onClick={() => onAddPin(p)}>
                <PlusIcon size={14} /> {p.title}
              </button>
            ))}
          </div>
        ) : null}
      </section>

      <div className="home__ask">
        <div className="home__label">Ask Spotter</div>
        <div className="home__chips">
          {SUGGESTIONS.map((q) => (
            <button key={q} className="chip" onClick={() => onAsk(q)}>
              {q}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** One widget on home: its own OpenUI program, rendered with fresh data, with move / change / open / remove. */
function WidgetTile({
  widget,
  isNew,
  first,
  last,
  onMove,
  onRemove,
  onChange,
  onOpen,
  onAsk,
}: {
  widget: HomeWidget;
  isNew: boolean;
  first: boolean;
  last: boolean;
  onMove: (d: number) => void;
  onRemove: () => void;
  onChange: (program: string) => void;
  onOpen: () => void;
  onAsk: (q: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [key, setKey] = useState(0);
  const change = async () => {
    const q = text.trim();
    if (!q || busy) return;
    setBusy(true);
    setError("");
    setEditing(false);
    try {
      const program = await generate({ question: q, kind: "widget", base: widget.program, onPartial: setPreview });
      onChange(program);
      setText("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPreview("");
      setBusy(false);
      setKey((k) => k + 1);
    }
  };
  return (
    <div className={`tile ${isNew ? "is-new" : ""} ${busy ? "is-busy" : ""}`}>
      <div className="tile__tools">
        <button type="button" onClick={() => onMove(-1)} disabled={first} aria-label="Move earlier" title="Move earlier">
          <BackIcon size={14} />
        </button>
        <button type="button" onClick={() => onMove(1)} disabled={last} aria-label="Move later" title="Move later">
          <BackIcon size={14} style={{ transform: "rotate(180deg)" }} />
        </button>
        <button type="button" onClick={() => setEditing((e) => !e)} aria-expanded={editing} aria-label="Change this widget" title="Change this widget">
          <PencilIcon size={14} />
        </button>
        <button type="button" onClick={onOpen} aria-label="Open as a screen" title="Open as a screen">
          <ArrowUpIcon size={14} style={{ transform: "rotate(45deg)" }} />
        </button>
        <button type="button" onClick={onRemove} aria-label="Remove from home" title="Remove from home">
          <CloseIcon size={14} />
        </button>
      </div>
      {editing ? (
        <form
          className="change-form tile__change"
          onSubmit={(e) => {
            e.preventDefault();
            change();
          }}
        >
          <input autoFocus value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setEditing(false)} placeholder="Change this widget: “show 12 weeks”, “only the chart”…" aria-label="Change this widget" maxLength={300} />
          <button type="submit" className="btn btn--primary btn--sm" disabled={!text.trim()}>
            Change
          </button>
        </form>
      ) : null}
      {busy ? (
        <div className="stream-status" role="status">
          <span className="stream-status__bar" />
          Changing this widget…
        </div>
      ) : null}
      {error ? <p className="adj__warn">{error}</p> : null}
      <Renderer
        key={key}
        library={library}
        response={preview || widget.program}
        isStreaming={false}
        toolProvider={toolProvider}
        onAction={(e: { type: string; humanFriendlyMessage?: string }) => e.type === "continue_conversation" && e.humanFriendlyMessage && onAsk(e.humanFriendlyMessage)}
      >
        <Renderer.Content style={{ opacity: 1 }} />
      </Renderer>
    </div>
  );
}

const BUILDER_IDEAS = [
  { label: "3 days, dumbbells only, 45 min", q: "Build me a 3-day program, I have dumbbells only, 45 minutes" },
  {
    label: "Push / pull / legs, my routine",
    q: "I train push/pull/legs, here's my routine. Push: bench press 4x6, overhead press 3x8, incline dumbbell press 3x10, lateral raise 3x15, rope pushdown 3x12. Pull: deadlift 3x5, pull-ups 4x8, barbell row 3x8, face pull 3x15, EZ-bar curl 3x10. Legs: back squat 4x6, Romanian deadlift 3x8, leg press 3x10, lying leg curl 3x12, standing calf raise 4x12.",
  },
  { label: "4 days, full gym, strength", q: "Make me a 4-day upper/lower strength program for a full gym, 60 minutes" },
];

/** Fresh log: the program comes first. The model writes it as an editable program screen. */
/** The program builder's request after an import: the client sends the log's workouts as context. */
const FROM_HISTORY = "Build my program from this history";

function ProgramStart({ onAsk }: { onAsk: (q: string) => void }) {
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
        <button className="btn btn--primary builder__history" onClick={() => onAsk(FROM_HISTORY)}>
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
          <button key={i.label} className="chip" onClick={() => onAsk(i.q)}>
            {i.label}
          </button>
        ))}
      </div>
      <button className="home__plan" onClick={adoptSampleProgram}>
        Or use the sample upper / lower program
      </button>
    </section>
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

/** Asking opens a new screen. Collapsed to one "Ask" button until tapped, so screens don't sit under a chat bar. */
function Composer({ value, onChange, onSubmit, busy }: { value: string; onChange: (v: string) => void; onSubmit: () => void; busy: boolean }) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <div className="composer composer--closed">
        <button type="button" className="ask-btn" onClick={() => setOpen(true)} disabled={busy}>
          <PencilIcon size={18} /> Ask
        </button>
      </div>
    );
  return (
    <div className="composer">
      <form
        className="composer__bar"
        onSubmit={(e) => {
          e.preventDefault();
          if (busy || !value.trim()) return;
          onSubmit();
          setOpen(false);
        }}
      >
        <input
          autoFocus
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
          placeholder="Ask Spotter about your training…"
          aria-label="Ask Spotter"
          maxLength={400}
        />
        <button type="button" className="composer__close" onClick={() => setOpen(false)} aria-label="Close">
          <CloseIcon size={18} />
        </button>
        <button type="submit" disabled={busy || !value.trim()} aria-label="Ask">
          <ArrowUpIcon size={18} />
        </button>
      </form>
    </div>
  );
}
