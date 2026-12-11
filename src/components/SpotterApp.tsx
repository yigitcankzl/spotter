"use client";

import { Renderer, type OpenUIError } from "@openuidev/react-lang";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { library } from "@/lib/library";
import { screenTitle, splitWidgets, toScreen, toWidget } from "@/lib/program-text";
import { errorMessage, generate, prefetch } from "@/lib/generate";
import { HOME_REQUEST, TODAY_ID, loadWidgets, resetWidgets, saveWidgets, type HomeWidget } from "@/lib/home-widgets";
import { loadDB, resetDemo, startFresh, storageProblem, subscribe } from "@/lib/store";
import { toolProvider } from "@/lib/tools";
import { ArrowUpIcon, BackIcon, CloseIcon, DumbbellIcon, HomeAddIcon, NewPageIcon, PencilIcon, PinIcon, PlusIcon, RefreshIcon } from "./icons";
import { VoiceButton } from "./VoiceButton";
import { NEXT_TIME_QUESTION, ScreenCaption } from "./blocks";
import { FROM_HISTORY } from "./ProgramStart";
import { WorkoutAsk } from "./WorkoutAsk";
import { useWorkoutMode, WorkoutModeHost } from "./WorkoutMode";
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
      /** the fixed fallback program is on screen, not a model reply */
      fixed?: boolean;
    };

// Three short ways in; anything else goes through Ask.
const SUGGESTIONS = [
  { label: "Bench lately", q: "Show me how my bench press has moved lately" },
  { label: "This week", q: "How did this week of training go?" },
  { label: "Last workout", q: "Show my last workout" },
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
    async (question: string, mode: "new" | "edit" = "new", opts: { fallback?: string; require?: { test: RegExp; why: string }; widget?: boolean } = {}) => {
      const q = question.trim();
      if (!q) return;
      setChanging(false);
      abortRef.current?.abort();
      const ctrl = (abortRef.current = new AbortController());
      const id = ++requestRef.current;
      const stale = () => requestRef.current !== id;
      const base = mode === "edit" && view.kind === "screen" && view.program ? view.program : null;
      const kind = !base && (opts.widget || HOME_REQUEST.test(q)) ? "widget" : "screen";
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
              const next = list[0]?.id === TODAY_ID ? [list[0], ...added, ...list.slice(1)] : [...added, ...list];
              saveWidgets(next);
              return next;
            });
            setView({ kind: "home" });
            mainRef.current?.scrollTo({ top: 0 });
            return;
          }
        }
        setView((v) => (v.kind === "screen" ? { ...v, program, streamText: "", base: null, streaming: false, retrying: false } : v));
        // The summary is on screen: write the next-time screen now, so it opens at once after Save.
        if (opts.require === SUMMARY_REQUIRED) prefetch({ question: NEXT_TIME_QUESTION });
      } catch (err) {
        if (stale()) return;
        if (opts.fallback) {
          console.info(`[spotter] using the fixed screen: ${(err as Error).message}`);
          setView((v) => (v.kind === "screen" ? { ...v, program: opts.fallback!, streamText: "", base: null, streaming: false, retrying: false, fixed: true } : v));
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

  const onHomeAlready = view.kind === "screen" && widgets.some((w) => w.question === view.question);
  /** "Add to home": this screen's program, with its root swapped to a Widget, at the top of home. */
  const addCurrentToHome = () => {
    if (view.kind !== "screen" || view.streaming || !view.program || onHomeAlready) return;
    const w = { id: `w-${Date.now().toString(36)}`, question: view.question, program: toWidget(view.program) };
    const [today, ...rest] = widgets;
    const next = today?.id === TODAY_ID ? [today, w, ...rest] : [w, ...widgets];
    setFresh([w.id]);
    saveHome(next);
  };

  const saveHome = (next: HomeWidget[]) => {
    setWidgets(next);
    saveWidgets(next);
  };
  const addPinToHome = (pin: Pin) => {
    const w = { id: `w-${Date.now().toString(36)}`, question: pin.question, program: toWidget(pin.program) };
    const [today, ...rest] = widgets;
    saveHome(today?.id === TODAY_ID ? [today, w, ...rest] : [w, ...widgets]);
  };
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
        {mounted ? <WorkoutModeHost
            onFinish={openSummary}
            onNearlyDone={() => prefetch({ question: "Finish my workout", require: SUMMARY_REQUIRED })}
            askPanel={(close) => <WorkoutAsk onClose={close} />}
          /> : null}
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
                onAddWidget={(q) => ask(q, "new", { widget: true })}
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
                <div className="screen-bar__spacer" />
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
                  className={`pin-btn ${onHomeAlready ? "is-pinned" : ""}`}
                  onClick={addCurrentToHome}
                  disabled={!hasScreen || onHomeAlready}
                  title="Put this screen on your home page as a widget"
                >
                  <HomeAddIcon size={16} />
                  <span className="screen-bar__change-long">{onHomeAlready ? "On home" : "Add to home"}</span>
                  <span className="screen-bar__change-short">{onHomeAlready ? "On home" : "Home"}</span>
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
                  <ScreenCaption.Provider value={{ asked: view.question, tag: view.fixed ? "fixed summary" : undefined }}>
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
                  </ScreenCaption.Provider>
                  {view.streaming && !isEditing ? <ScreenSkeleton compact /> : null}
                </div>
              ) : view.streaming ? (
                <ScreenSkeleton />
              ) : null}
            </div>
          )}
        </main>

        <Composer value={input} onChange={setInput} onSubmit={(said) => ask(said ?? input)} busy={view.kind === "screen" && view.streaming} />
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
  onAddWidget,
  onData,
  widgets,
  fresh,
  onWidgets,
  onOpenWidget,
  pins,
  onAddPin,
}: {
  onAsk: (q: string) => void;
  onAddWidget: (q: string) => void;
  onData: (a: "demo" | "fresh") => void;
  widgets: HomeWidget[];
  fresh: string[];
  onWidgets: (next: HomeWidget[]) => void;
  onOpenWidget: (w: HomeWidget) => void;
  pins: Pin[];
  onAddPin: (p: Pin) => void;
}) {
  const db = loadDB();
  const [welcome, setWelcome] = useState(() => !localStorage.getItem(WELCOME_KEY));
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const dismiss = () => {
    localStorage.setItem(WELCOME_KEY, "1");
    setWelcome(false);
  };
  const now = new Date();
  const hour = now.getHours();
  const greet = hour < 5 ? "Up late" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const dateLabel = now.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
  const name = db.demo ? db.lifter.name : "";
  const onHome = new Set(widgets.map((w) => w.question));
  const addable = pins.filter((p) => !onHome.has(p.question)).slice(0, 4);
  const today = widgets.find((w) => w.id === TODAY_ID);
  const rest = widgets.filter((w) => w.id !== TODAY_ID);
  const move = (w: HomeWidget, d: number) => {
    const i = widgets.indexOf(w);
    const j = i + d;
    // Today stays first; the others move among themselves.
    if (j < 0 || j >= widgets.length || widgets[j].id === TODAY_ID) return;
    const next = [...widgets];
    [next[i], next[j]] = [next[j], next[i]];
    onWidgets(next);
  };
  const tile = (w: HomeWidget, i: number, list: HomeWidget[]) => (
    <WidgetTile
      key={w.id}
      widget={w}
      isToday={w.id === TODAY_ID}
      isNew={fresh.includes(w.id)}
      first={i === 0}
      last={i === list.length - 1}
      onMove={(d) => move(w, d)}
      onRemove={() => onWidgets(widgets.filter((x) => x.id !== w.id))}
      onChange={(program) => onWidgets(widgets.map((x) => (x.id === w.id ? { ...x, program } : x)))}
      onOpen={() => onOpenWidget(w)}
      onAsk={onAsk}
    />
  );
  return (
    // Written by hand: only the greeting (and the welcome note). Every block under it is a widget:
    // a stored OpenUI program with its own Queries, a pencil to change it, and a way to open it as a screen.
    <div className="home home--widgets">
      <div className="home__top">
        <div className="home__lead">
          <div className="home__greet">
            <span>{dateLabel}</span>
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
        {today ? <div className="home__today-slot">{tile(today, 0, [today])}</div> : null}
      </div>

      <section className="home__widgets" aria-label="Your home widgets">
        {rest.length ? <div className="widget-grid">{rest.map((w, i) => tile(w, i, rest))}</div> : null}
        <div className="home__add">
          {adding ? (
            <form
              className="change-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!text.trim()) return;
                onAddWidget(text.trim());
                setText("");
                setAdding(false);
              }}
            >
              <input
                autoFocus
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && setAdding(false)}
                placeholder="What should it show? “my squat chart”, “sets per muscle this week”…"
                aria-label="Add a widget"
                maxLength={300}
              />
              <button type="submit" className="btn btn--primary btn--sm" disabled={!text.trim()}>
                Add
              </button>
            </form>
          ) : (
            <button type="button" className="home__add-btn" onClick={() => setAdding(true)}>
              <PlusIcon size={16} /> Add a widget
            </button>
          )}
          {addable.length ? (
            <div className="home__addpins">
              <span>Or a pinned screen:</span>
              {addable.map((p) => (
                <button key={p.id} className="chip" onClick={() => onAddPin(p)}>
                  <PlusIcon size={14} /> {p.title}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </section>

      <div className="home__ask">
        <div className="home__label">Ask Spotter</div>
        <div className="home__chips">
          {SUGGESTIONS.map((x) => (
            <button key={x.label} className="chip" onClick={() => onAsk(x.q)}>
              {x.label}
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
  isToday,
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
  isToday?: boolean;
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
    <div className={`tile ${isToday ? "tile--today" : ""} ${isNew ? "is-new" : ""} ${busy ? "is-busy" : ""}`}>
      <div className="tile__tools">
        {isToday ? null : (
          <>
            <button type="button" onClick={() => onMove(-1)} disabled={first} aria-label="Move earlier" title="Move earlier">
              <BackIcon size={14} />
            </button>
            <button type="button" onClick={() => onMove(1)} disabled={last} aria-label="Move later" title="Move later">
              <BackIcon size={14} style={{ transform: "rotate(180deg)" }} />
            </button>
          </>
        )}
        <button type="button" onClick={() => setEditing((e) => !e)} aria-expanded={editing} aria-label="Change this widget" title="Change this widget">
          <PencilIcon size={14} />
        </button>
        <button type="button" onClick={onOpen} aria-label="Open as a screen" title="Open as a screen">
          <ArrowUpIcon size={14} style={{ transform: "rotate(45deg)" }} />
        </button>
        {isToday ? null : (
          <button type="button" onClick={onRemove} aria-label="Remove from home" title="Remove from home">
            <CloseIcon size={14} />
          </button>
        )}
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
function Composer({ value, onChange, onSubmit, busy }: { value: string; onChange: (v: string) => void; onSubmit: (said?: string) => void; busy: boolean }) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <div className="composer composer--closed">
        <button type="button" className="ask-btn" onClick={() => setOpen(true)} disabled={busy}>
          <NewPageIcon size={18} /> Ask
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
        <VoiceButton
          disabled={busy}
          onText={onChange}
          onFinal={(said) => {
            onChange(said);
            onSubmit(said);
            setOpen(false);
          }}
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
