// Spotter's OpenUI component library. The model writes screens with these components only.

import { action, createLibrary, defineComponent, reactive } from "@openuidev/react-lang";
import { z } from "zod/v4";
import {
  ActionButtonView,
  ExerciseCardView,
  FollowUpsView,
  HealthNoteView,
  MuscleVolumeView,
  NoteView,
  RecordListView,
  ScreenView,
  SectionView,
  SessionListView,
  StatRowView,
  StatView,
  TextView,
  WeekStripView,
  WorkoutProgressView,
} from "../components/blocks";
import { ProgressChartView } from "../components/ProgressChart";
import { RestTimerView } from "../components/RestTimer";
import { SetLoggerView } from "../components/SetLogger";

const data = z.any();

const Stat = defineComponent({
  name: "Stat",
  description: "One number with a label. value comes from a Query field, never typed by you.",
  props: z.object({
    label: z.string(),
    value: z.any(),
    hint: z.string().optional(),
    tone: z.enum(["default", "accent", "pr", "warn"]).optional(),
  }),
  component: ({ props }) => <StatView label={props.label} value={props.value} hint={props.hint} tone={props.tone} />,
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
    "Fixed safety line: 'If pain persists, see a professional'. REQUIRED on every screen where the lifter mentions pain, injury, soreness that hurts, or a medical condition.",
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
  description: "Progress ring for today's workout: sets done, time estimate, kg lifted. Pass the whole get_today_plan result.",
  props: z.object({ plan: data }),
  component: ({ props }) => <WorkoutProgressView plan={props.plan} />,
});

const SetLogger = defineComponent({
  name: "SetLogger",
  description:
    "Strong/Hevy-style set table for one exercise: previous, kg, reps, check. exercise = one item of get_today_plan.exercises. logged = the $set binding. onLog = the action that saves the set and refreshes the plan.",
  props: z.object({
    exercise: data,
    logged: reactive(z.any()),
    onLog: action(),
  }),
  component: ({ props }) => <SetLoggerView exercise={props.exercise} logged={props.logged} onLog={props.onLog} />,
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
  description: "List of personal records with trophy icons. records = personal_records.records.",
  props: z.object({ records: data }),
  component: ({ props }) => <RecordListView records={props.records} />,
});

const ExerciseCard = defineComponent({
  name: "ExerciseCard",
  description: "One exercise: muscles, equipment, how-to, the lifter's last sets. exercise = an exercise_info result or one search_exercises result. Optional button.",
  props: z.object({ exercise: data, action: action().optional(), actionLabel: z.string().optional() }),
  component: ({ props }) => <ExerciseCardView exercise={props.exercise} action={props.action} actionLabel={props.actionLabel} />,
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
  RestTimer.ref,
  ProgressChart.ref,
  MuscleVolume.ref,
  WeekStrip.ref,
  SessionList.ref,
  RecordList.ref,
  ExerciseCard.ref,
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

const Screen = defineComponent({
  name: "Screen",
  description: "The whole app screen. title is short (2-4 words), subtitle is one short line.",
  props: z.object({
    title: z.any(),
    subtitle: z.any().optional(),
    children: z.array(z.union([Section.ref, ...blockRefs])),
  }),
  component: ({ props, renderNode }) => (
    <ScreenView title={props.title == null ? "" : String(props.title)} subtitle={props.subtitle == null ? null : String(props.subtitle)}>
      {renderNode(props.children)}
    </ScreenView>
  ),
});

export const library = createLibrary({
  root: "Screen",
  components: [
    Screen,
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
    RestTimer,
    ProgressChart,
    MuscleVolume,
    WeekStrip,
    SessionList,
    RecordList,
    ExerciseCard,
  ],
  componentGroups: [
    { name: "Layout", components: ["Screen", "Section", "StatRow", "Stat", "Text", "Note", "FollowUps", "Button"] },
    {
      name: "Workout",
      components: ["WorkoutProgress", "SetLogger", "RestTimer"],
      notes: [
        "- A workout screen renders one SetLogger per exercise with @Each over plan.exercises, wired to a log_set Mutation through the $set binding (see the example).",
      ],
    },
    {
      name: "Progress & volume",
      components: ["ProgressChart", "MuscleVolume", "WeekStrip", "SessionList", "RecordList", "ExerciseCard"],
    },
    { name: "Safety", components: ["HealthNote"] },
  ],
});
