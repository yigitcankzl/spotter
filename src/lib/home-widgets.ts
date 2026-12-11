// The home page's widgets: small OpenUI programs (root = Widget(...)) kept in this browser.
// Each re-runs its Queries whenever home opens, with no model call.

export interface HomeWidget {
  id: string;
  /** what was asked to make it (shown as its tooltip, and sent when the widget is changed) */
  question: string;
  program: string;
  /** one of the defaults below, written for the demo by hand, not by the model */
  isDefault?: boolean;
}

const KEY = "spotter.home.v1";

/** "Put my squat chart on my home page": the reply is home widgets, not a screen. */
export const HOME_REQUEST = /\b(?:on|to|onto|in)\s+(?:my\s+|the\s+)?home(?:\s*(?:page|screen))?\b|\bwidgets?\b|\bdashboard\b/i;

/** Default widgets for the demo log, written by hand. The lifter can remove or change them. */
export const DEFAULT_WIDGETS: HomeWidget[] = [
  {
    id: "default-week",
    isDefault: true,
    question: "How much did I train this week?",
    program: `root = Widget(week.screenTitle, week.range, [nums, strip])
week = Query("weekly_volume", {}, {stats: {sessions: {}, sets: {}, volume: {}}, days: [], muscles: []})
nums = StatRow([Stat(week.stats.sessions), Stat(week.stats.sets), Stat(week.stats.volume)])
strip = WeekStrip(week)`,
  },
  {
    id: "default-bench",
    isDefault: true,
    question: "How's my bench going?",
    program: `root = Widget(hist.screenTitle, hist.subtitle, [chart])
hist = Query("exercise_history", {exercise: "bench press", weeks: 8}, {exercise: {name: ""}, points: [], stats: {}})
chart = ProgressChart(hist)`,
  },
  {
    id: "default-prs",
    isDefault: true,
    question: "What are my PRs?",
    program: `root = Widget(recs.screenTitle, recs.subtitle, [list])
recs = Query("personal_records", {limit: 4}, {records: [], stats: {}})
list = RecordList(recs.records)`,
  },
];

export function loadWidgets(demo: boolean): HomeWidget[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // unreadable: start from the defaults
  }
  return demo ? DEFAULT_WIDGETS : [];
}

export function saveWidgets(list: HomeWidget[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // storage blocked: the app already warns that nothing is being saved
  }
}

export const resetWidgets = (demo: boolean) => saveWidgets(demo ? DEFAULT_WIDGETS : []);
