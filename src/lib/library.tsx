// Spotter's OpenUI component library. The model writes screens with these components only.

import { action, createLibrary, defineComponent, reactive } from "@openuidev/react-lang";
import { z } from "zod/v4";
import {
  ActionButtonView,
  ColumnsView,
  ExerciseCardView,
  FollowUpsView,
  FormGuideView,
  HealthNoteView,
  MuscleVolumeView,
  NoteView,
  RecordListView,
  ScreenView,
  SectionView,
  SessionDetailView,
  SessionListView,
  StatRowView,
  StatView,
  SwapListView,
  TextView,
  WeekStripView,
  WorkoutProgressView,
  WorkoutSummaryView,
  WidgetView,
  WidgetGridView,
  AdjustCardView,
  AdviceListView,
  TodayCardView,
} from "../components/blocks";
import { MovementSketchView } from "../components/MovementSketch";
import { PlateMathView } from "../components/PlateMath";
import { ProgressChartView } from "../components/ProgressChart";
import { RestTimerView } from "../components/RestTimer";
import { SetLoggerView } from "../components/SetLogger";
import { ProgramEditorView } from "../components/ProgramEditor";

const data = z.any();

type StatObject = { label?: unknown; value?: unknown; hint?: unknown; tone?: unknown };
const isStatObject = (v: unknown): v is StatObject => !!v && typeof v === "object" && "label" in v && "value" in v;
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? null : String(v));

const Stat = defineComponent({
  name: "Stat",
  description:
    "One number with a label. Preferred: Stat(x.stats.name) with a ready-made stat from a tool (label, value and hint all come from the tool). Otherwise Stat(label, value, hint, tone) where value is a Query field, never typed by you.",
  props: z.object({
    label: z.any(),
    value: z.any().optional(),
    hint: z.string().optional(),
    tone: z.enum(["default", "accent", "pr", "warn"]).optional(),
  }),
  component: ({ props }) => {
    // A tool stat object passed whole: its own label, value, hint and tone win.
    if (isStatObject(props.label)) {
      const o = props.label;
      return <StatView label={str(o.label) ?? ""} value={o.value} hint={str(o.hint)} tone={str(o.tone) ?? props.tone} />;
    }
    // Still loading: the stat object is an empty default.
    if (props.label && typeof props.label === "object") return <StatView label="" value={null} />;
    return <StatView label={str(props.label) ?? ""} value={props.value} hint={props.hint} tone={props.tone} />;
  },
});

const StatRow = defineComponent({
  name: "StatRow",
  description: "2-4 Stats side by side.",
  props: z.object({ stats: z.array(Stat.ref) }),
  component: ({ props, renderNode }) => <StatRowView>{renderNode(props.stats)}</StatRowView>,
});

const Text = defineComponent({
  name: "Text",
  description: "A short line of text. Max 2 sentences.",
  props: z.object({ content: z.any(), tone: z.enum(["body", "muted", "lead"]).optional() }),
  component: ({ props }) => <TextView content={props.content} tone={props.tone} />,
});

const Note = defineComponent({
  name: "Note",
  description: "Highlighted tip or info box.",
  props: z.object({ kind: z.enum(["info", "tip"]), title: z.string(), body: z.any().optional() }),
  component: ({ props }) => <NoteView kind={props.kind} title={props.title} body={props.body} />,
});

const HealthNote = defineComponent({
  name: "HealthNote",
  description:
    "Fixed safety line: 'If pain persists, see a professional'. REQUIRED on every screen where the lifter mentions pain, injury, soreness that hurts, or a medical condition, and never on other screens.",
  props: z.object({}),
  component: () => <HealthNoteView />,
});

const FollowUps = defineComponent({
  name: "FollowUps",
  description: "2-3 short follow-up questions the lifter can tap. Each opens a new screen.",
  props: z.object({ items: z.array(z.string()) }),
  component: ({ props }) => <FollowUpsView items={props.items} />,
});

const Button = defineComponent({
  name: "Button",
  description: "A button that runs an action, e.g. Action([@Run(finish), @Run(plan)]).",
  props: z.object({
    label: z.string(),
    action: action(),
    variant: z.enum(["primary", "secondary", "ghost"]).optional(),
  }),
  component: ({ props }) => <ActionButtonView label={props.label} action={props.action} variant={props.variant} />,
});

const WorkoutProgress = defineComponent({
  name: "WorkoutProgress",
  description: "Progress ring for today's workout: sets done, time estimate, kg lifted, the Start workout button that opens workout mode (full screen, one lift at a time, big set rows, rest countdown; no model call), and a Finish workout button once a set is logged. Pass the whole get_today_plan result.",
  props: z.object({ plan: data }),
  component: ({ props }) => <WorkoutProgressView plan={props.plan} />,
});

const SetLogger = defineComponent({
  name: "SetLogger",
  description:
    "Strong/Hevy-style set table for one exercise: previous, kg, reps, check, plus a Swap menu with catalog alternatives. exercise = one item of get_today_plan.exercises. logged = the $set binding. onLog = the action that saves the set and refreshes the plan. swap = the $swap binding, onSwap = the action that runs swap_exercise and refreshes the plan.",
  props: z.object({
    exercise: data,
    logged: reactive(z.any()),
    onLog: action(),
    swap: reactive(z.any().optional()),
    onSwap: action().optional(),
  }),
  component: ({ props }) => (
    <SetLoggerView exercise={props.exercise} logged={props.logged} onLog={props.onLog} swap={props.swap} onSwap={props.onSwap} />
  ),
});

const ProgramEditor = defineComponent({
  name: "ProgramEditor",
  description:
    "The editable program: every day with its lifts (drawing, sets × reps steppers, Swap, remove, Add a lift), warnings, and its own 'Use this program' button. draft = the whole program_draft result. edit = the $edit binding. onEdit = the action that runs edit_program and refreshes the draft. onSave = the action that runs save_program and refreshes the draft.",
  props: z.object({ draft: data, edit: reactive(z.any()), onEdit: action(), onSave: action() }),
  component: ({ props }) => <ProgramEditorView draft={props.draft} edit={props.edit} onEdit={props.onEdit} onSave={props.onSave} />,
});

const RestTimer = defineComponent({
  name: "RestTimer",
  description: "Rest countdown pinned to the bottom of the screen. Starts by itself whenever a set is logged. Put exactly one on every workout screen.",
  props: z.object({ seconds: z.number().optional() }),
  component: ({ props }) => <RestTimerView seconds={props.seconds} />,
});

const ProgressChart = defineComponent({
  name: "ProgressChart",
  description: "Line chart of one lift over time with PR and deload markers. history = the whole exercise_history result. metric 'e1rm' (default) or 'top' (top set weight).",
  props: z.object({ history: data, metric: z.enum(["e1rm", "top"]).optional() }),
  component: ({ props }) => <ProgressChartView history={props.history} metric={props.metric} />,
});

const MuscleVolume = defineComponent({
  name: "MuscleVolume",
  description: "Horizontal bars of hard sets per muscle group for a week, with last week as a marker and the 10-20 set range. week = the whole weekly_volume result. show 'all' (default) or 'trained'.",
  props: z.object({ week: data, show: z.enum(["all", "trained"]).optional() }),
  component: ({ props }) => <MuscleVolumeView week={props.week} show={props.show} />,
});

const WeekStrip = defineComponent({
  name: "WeekStrip",
  description: "Mon-Sun strip showing which days were trained and how many sets. week = the whole weekly_volume result.",
  props: z.object({ week: data }),
  component: ({ props }) => <WeekStripView week={props.week} />,
});

const SessionList = defineComponent({
  name: "SessionList",
  description: "List of workouts. sessions = list_recent_sessions.sessions or weekly_volume.sessionsList.",
  props: z.object({ sessions: data }),
  component: ({ props }) => <SessionListView sessions={props.sessions} />,
});

const RecordList = defineComponent({
  name: "RecordList",
  description: "List of personal records, each with a small drawing of the lift. records = personal_records.records.",
  props: z.object({ records: data }),
  component: ({ props }) => <RecordListView records={props.records} />,
});

const ExerciseCard = defineComponent({
  name: "ExerciseCard",
  description: "One exercise: muscles, equipment, how-to, the lifter's last sets. exercise = an exercise_info result or one search_exercises result. Optional button.",
  props: z.object({ exercise: data, action: action().optional(), actionLabel: z.string().optional() }),
  component: ({ props }) => <ExerciseCardView exercise={props.exercise} action={props.action} actionLabel={props.actionLabel} />,
});

const SwapList = defineComponent({
  name: "SwapList",
  description:
    "Alternatives for one exercise, each with a 'Swap in' button. options = the whole swap_options result. swap = the $swap binding. onSwap = the action that runs swap_exercise.",
  props: z.object({ options: data, swap: reactive(z.any()), onSwap: action() }),
  component: ({ props }) => <SwapListView options={props.options} swap={props.swap} onSwap={props.onSwap} />,
});

const WorkoutSummary = defineComponent({
  name: "WorkoutSummary",
  description: "The finished-workout card: saved badge, sets, kg lifted vs last time, PR count, time, a table of each lift today vs last time, and its own Save workout button (hidden once saved). summary = the whole workout_summary result. onSave = the action that runs finish_workout and refreshes the summary.",
  props: z.object({ summary: data, onSave: action().optional() }),
  component: ({ props }) => <WorkoutSummaryView summary={props.summary} onSave={props.onSave} />,
});

const SessionDetail = defineComponent({
  name: "SessionDetail",
  description: "One past workout: day, sets and kg lifted vs the same day before, then every lift and set. session = the whole session_detail result.",
  props: z.object({ session: data }),
  component: ({ props }) => <SessionDetailView session={props.session} />,
});

const FormGuide = defineComponent({
  name: "FormGuide",
  description: "Curated setup, steps and common mistakes for one lift, with its source. guide = the whole form_guide result.",
  props: z.object({ guide: data }),
  component: ({ props }) => <FormGuideView guide={props.guide} />,
});

const MovementSketch = defineComponent({
  name: "MovementSketch",
  description:
    "Ink drawing of how a lift moves (start and end pose, animated). exercise = the lift's name. SetLogger, SwapList, FormGuide, RecordList and ExerciseCard already draw it, so use it only on other screens, e.g. a Columns comparison of two lifts. size: \"small\" or \"large\" (default).",
  props: z.object({ exercise: z.string(), size: z.enum(["small", "large"]).optional() }),
  component: ({ props }) => <MovementSketchView exercise={props.exercise} size={props.size === "small" ? "sm" : "lg"} />,
});

const AdjustCard = defineComponent({
  name: "AdjustCard",
  description:
    "A change to the workout in progress: each lift dropped, swapped or cut, what stays (logged sets), what is left after, and its own Apply change / Undo buttons. change = the whole plan_adjustment result. onApply = the action that runs apply_adjustment and refreshes the change. onUndo = the action that runs undo_adjustment and refreshes the change.",
  props: z.object({ change: data, onApply: action(), onUndo: action().optional() }),
  component: ({ props }) => <AdjustCardView change={props.change} onApply={props.onApply} onUndo={props.onUndo} />,
});

const AdviceList = defineComponent({
  name: "AdviceList",
  description:
    "Next workout, lift by lift: add weight, repeat or deload, the next weight and why, plus its own 'Apply to my program' button. advice = the whole next_session_advice result. onApply = the action that runs apply_advice and refreshes the advice.",
  props: z.object({ advice: data, onApply: action().optional() }),
  component: ({ props }) => <AdviceListView advice={props.advice} onApply={props.onApply} />,
});

const TodayCard = defineComponent({
  name: "TodayCard",
  description:
    "Today's workout as a card with its own Start / Continue workout button (opens workout mode), or the program builder when there is no program yet. plan = the whole get_today_plan result. Made for the home page.",
  props: z.object({ plan: data }),
  component: ({ props }) => <TodayCardView plan={props.plan} />,
});

const PlateMath = defineComponent({
  name: "PlateMath",
  description:
    "Drawn plate calculator for a barbell: the plates to load on each side for a weight, with the lifter's own bar and plates, e.g. \"20 kg bar + 20 + 10 + 2.5 each side\". weight = a weight number from a tool (already in the lifter's unit), e.g. ex.suggestedKg or ex.sets[0].kg from get_today_plan; never typed by you. title: optional short label (\"Set 1\").",
  props: z.object({ weight: z.any(), title: z.string().optional() }),
  component: ({ props }) => <PlateMathView weight={Number(props.weight) || 0} title={props.title} />,
});

const blockRefs = [
  StatRow.ref,
  Stat.ref,
  Text.ref,
  Note.ref,
  HealthNote.ref,
  FollowUps.ref,
  Button.ref,
  WorkoutProgress.ref,
  SetLogger.ref,
  ProgramEditor.ref,
  RestTimer.ref,
  ProgressChart.ref,
  MuscleVolume.ref,
  WeekStrip.ref,
  SessionList.ref,
  RecordList.ref,
  ExerciseCard.ref,
  SwapList.ref,
  WorkoutSummary.ref,
  SessionDetail.ref,
  FormGuide.ref,
  MovementSketch.ref,
  AdjustCard.ref,
  AdviceList.ref,
  PlateMath.ref,
  TodayCard.ref,
] as const;

const Section = defineComponent({
  name: "Section",
  description: "A titled group on the screen.",
  props: z.object({
    title: z.string().optional(),
    children: z.array(z.union(blockRefs)),
  }),
  component: ({ props, renderNode }) => <SectionView title={props.title}>{renderNode(props.children)}</SectionView>,
});

const Columns = defineComponent({
  name: "Columns",
  description:
    "Two columns on a wide screen (main ~2/3, side ~1/3), stacked on a phone. Use it when a screen has one big block (chart, exercise list, table) plus stats or controls that belong beside it.",
  props: z.object({
    main: z.array(z.union([Section.ref, ...blockRefs])),
    side: z.array(z.union([Section.ref, ...blockRefs])),
  }),
  component: ({ props, renderNode }) => <ColumnsView main={renderNode(props.main)} side={renderNode(props.side)} />,
});

const Screen = defineComponent({
  name: "Screen",
  description: "The whole app screen. title is short (2-4 words), subtitle is one short line.",
  props: z.object({
    title: z.any(),
    subtitle: z.any().optional(),
    children: z.array(z.union([Columns.ref, Section.ref, ...blockRefs])),
  }),
  component: ({ props, renderNode }) => (
    <ScreenView title={props.title == null ? "" : String(props.title)} subtitle={props.subtitle == null ? null : String(props.subtitle)}>
      {renderNode(props.children)}
    </ScreenView>
  ),
});

const Widget = defineComponent({
  name: "Widget",
  description:
    "A home-page widget: a small card with a title, a one-line subtitle and 1-2 compact blocks (a Stat or StatRow, ProgressChart, WeekStrip, MuscleVolume, RecordList, SessionList or SessionDetail). It re-runs its Queries every time home opens. No FollowUps, buttons, SetLogger or HealthNote in a widget.",
  props: z.object({
    title: z.any(),
    subtitle: z.any().optional(),
    children: z.array(z.union([Columns.ref, Section.ref, ...blockRefs])),
  }),
  component: ({ props, renderNode }) => (
    <WidgetView title={props.title == null ? "" : String(props.title)} subtitle={props.subtitle == null ? null : String(props.subtitle)}>
      {renderNode(props.children)}
    </WidgetView>
  ),
});

const Widgets = defineComponent({
  name: "Widgets",
  description: "Root for a 'put X on my home page' reply: one Widget per thing asked for. The app adds each to the home page.",
  props: z.object({ widgets: z.array(Widget.ref) }),
  component: ({ props, renderNode }) => <WidgetGridView>{renderNode(props.widgets)}</WidgetGridView>,
});

export const library = createLibrary({
  root: "Screen",
  components: [
    Screen,
    Columns,
    Section,
    StatRow,
    Stat,
    Text,
    Note,
    HealthNote,
    FollowUps,
    Button,
    WorkoutProgress,
    SetLogger,
    ProgramEditor,
    RestTimer,
    ProgressChart,
    MuscleVolume,
    WeekStrip,
    SessionList,
    RecordList,
    ExerciseCard,
    SwapList,
    WorkoutSummary,
    SessionDetail,
    FormGuide,
    MovementSketch,
    AdjustCard,
    AdviceList,
    Widget,
    Widgets,
    PlateMath,
    TodayCard,
  ],
  componentGroups: [
    { name: "Layout", components: ["Screen", "Columns", "Section", "StatRow", "Stat", "Text", "Note", "FollowUps", "Button"] },
    {
      name: "Workout",
      components: ["WorkoutProgress", "SetLogger", "RestTimer", "SwapList", "WorkoutSummary", "ProgramEditor", "AdjustCard", "AdviceList", "PlateMath"],
      notes: [
        "- SetLogger, SwapList and ProgramEditor write to a $binding and then run an action; see the patterns below for the exact wiring.",
        "- AdjustCard and AdviceList carry their own buttons; wire them as in the patterns below.",
      ],
    },
    {
      name: "History & progress",
      components: ["ProgressChart", "MuscleVolume", "WeekStrip", "SessionList", "SessionDetail", "RecordList"],
    },
    { name: "Exercises", components: ["ExerciseCard", "FormGuide", "MovementSketch"] },
    { name: "Safety", components: ["HealthNote"] },
    { name: "Home page", components: ["Widgets", "Widget", "TodayCard"], notes: ["- Only for requests to put something on the home page; see the home widget pattern."] },
  ],
});
