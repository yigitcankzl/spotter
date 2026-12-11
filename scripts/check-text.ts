// Self-check for the program-text helpers: `node scripts/check-text.ts`
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";

// App modules import each other without extensions, as Next does.
register("./node-hooks.mjs", import.meta.url);
const { PATTERNS, parseSketch, sketchProblems, sketchSvg } = await import("../src/lib/movements.ts");
const { painParts, bodyParts, hurts } = await import("../src/lib/pain.ts");
const {
  guardProgram, splitWidgets, toWidget, toScreen, dropRef, adoptOrphans, listSectionChild, refreshPlanAfterSwap, useToolTitle, changedStatements, fixPlanTitle, hoistQueries, splitStatements, completeStatements,
  statementNames, addsToTitle,
} = await import("../src/lib/program-text.ts");


const partial = 'root = Screen("A", [b, c])\nb = Query("x", {a: "1\\n2"}, {})\nc = Section("S", [\n  d,\n';
assert.equal(completeStatements(partial), 'root = Screen("A", [b, c])\nb = Query("x", {a: "1\\n2"}, {})');
assert.deepEqual(statementNames('root = X()\n$set = null\nplan = Query("a")'), ["root", "$set", "plan"]);
assert.equal(adoptOrphans('root = Screen("A", "b", [x])\nx = Text("t")\nFollowUps(["q"])'), 'root = Screen("A", "b", [x, extra1])\nx = Text("t")\nextra1 = FollowUps(["q"])');
assert.equal(adoptOrphans('root = Screen("A", "b", [x])\nx = Text("t")\nmore = FollowUps(["q"])\nq = Query("t", {}, {})'), 'root = Screen("A", "b", [x, more])\nx = Text("t")\nmore = FollowUps(["q"])\nq = Query("t", {}, {})');
assert.equal(adoptOrphans('root = Screen("K", "", [a, b])\nHealthNote()\na = Text(x.y)\nb = FollowUps(["q"])'), 'root = Screen("K", "", [extra1, a, b])\nextra1 = HealthNote()\na = Text(x.y)\nb = FollowUps(["q"])');
assert.equal(useToolTitle('root = Screen("Build me a program", "PPL", [e])\nd = Query("program_draft", {name: "PPL", days: []}, {days: []})'), 'root = Screen(d.screenTitle, "PPL", [e])\nd = Query("program_draft", {name: "PPL", days: []}, {days: []})');
assert.equal(fixPlanTitle('root = Screen("Quick Upper", plan.timeLabel, [a])\nplan = Query("get_today_plan", {minutes: 30}, {})\na = SetLogger(x)'), 'root = Screen(plan.day, plan.timeLabel, [a])\nplan = Query("get_today_plan", {minutes: 30}, {})\na = SetLogger(x)');
assert.equal(fixPlanTitle('root = Screen("Knee", "", [a])\nplan = Query("get_today_plan", {}, {})'), 'root = Screen("Knee", "", [a])\nplan = Query("get_today_plan", {}, {})');
assert.equal(hoistQueries('g = FormGuide(Query("form_guide", {exercise: "a(b)"}, {steps: []}))'), 'g = FormGuide(q1)\nq1 = Query("form_guide", {exercise: "a(b)"}, {steps: []})');
assert.deepEqual(splitStatements('a = X([\n  b,\n])\nb = Y()'), ['a = X([\n  b,\n])', 'b = Y()']);
assert.deepEqual(changedStatements('root = S([a])\na = Q("x", {})', ['root = S([a, b])', 'a = Q("x",  {})', 'b = T()']), ['root = S([a, b])', 'b = T()']);
const swapEdit = 'plan = Query("get_today_plan", {}, {})\nswapEx = Mutation("swap_exercise", {swap: $swap})\npicker = SwapList(opts, $swap, Action([@Run(swapEx)]))\ndoSwap = Action([@Run(swapEx), @Run(plan)])';
assert.equal(
  refreshPlanAfterSwap(swapEdit),
  'plan = Query("get_today_plan", {}, {})\nswapEx = Mutation("swap_exercise", {swap: $swap})\npicker = SwapList(opts, $swap, Action([@Run(swapEx), @Run(plan)]))\ndoSwap = Action([@Run(swapEx), @Run(plan)])',
);
const swapScreen = 'swapEx = Mutation("swap_exercise", {swap: $swap})\npicker = SwapList(opts, $swap, Action([@Run(swapEx)]))';
assert.equal(refreshPlanAfterSwap(swapScreen), swapScreen);
assert.equal(
  useToolTitle('root = Screen("Knee-friendly legs", "Avoid squats", [a])\nopts = Query("search_exercises", {muscle: "Quads"}, {results: []})'),
  'root = Screen(opts.screenTitle, "Avoid squats", [a])\nopts = Query("search_exercises", {muscle: "Quads"}, {results: []})',
);
const compare = 'root = Screen("Squat vs deadlift", null, [a])\nq1 = Query("exercise_history", {exercise: "squat"}, {})\nq2 = Query("exercise_history", {exercise: "deadlift"}, {})';
assert.equal(useToolTitle(compare), compare);
assert.equal(useToolTitle('root = Screen(sum.screenTitle, sum.subtitle, [c])\nsum = Query("workout_summary", {}, {})'), 'root = Screen(sum.screenTitle, sum.subtitle, [c])\nsum = Query("workout_summary", {}, {})');
assert.equal(useToolTitle('root = Screen(last.title, last.subtitle, [d])\nlast = Query("session_detail", {ago: 0}, {})'), 'root = Screen(last.screenTitle, last.subtitle, [d])\nlast = Query("session_detail", {ago: 0}, {})');
assert.equal(useToolTitle('root = Screen("Your \\"PRs\\"", recs.subtitle, [l])\nrecs = Query("personal_records", {}, {})'), 'root = Screen(recs.screenTitle, recs.subtitle, [l])\nrecs = Query("personal_records", {}, {})');
assert.equal(listSectionChild('body = Section("Replace deadlift with", SwapList(opts, $swap, doSwap))'), 'body = Section("Replace deadlift with", [SwapList(opts, $swap, doSwap)])');
assert.equal(listSectionChild('a = Section("Lifts", list)'), 'a = Section("Lifts", [list])');
assert.equal(listSectionChild('a = Section("Lifts", [list, more])'), 'a = Section("Lifts", [list, more])');

// A subtitle that repeats the title is left out (weekly_volume's label and screenTitle are both "This week").
assert.equal(addsToTitle("This week", "This week"), false);
assert.equal(addsToTitle("This week's volume", "this week"), false);
assert.equal(addsToTitle("This week", "Mon 7 – Sun 13 Dec"), true);
assert.equal(addsToTitle("Weekly", "week"), true);
assert.equal(addsToTitle("A", null), false);

// Guardrails on model output.
{
  const g = guardProgram('root = Screen("A", "b", [s1, s2, tip, hn, more])\ns1 = Stat("Best", "120 kg")\ns2 = Stat(h.stats.best)\ntip = Text("Keep your chest up and brace hard")\nhn = HealthNote()\nmore = FollowUps(["x"])\nh = Query("exercise_history", {exercise: "squat"}, {})', "How do I squat?");
  assert.equal(g.program, 'root = Screen("A", "b", [s2, more])\ns2 = Stat(h.stats.best)\nmore = FollowUps(["x"])\nh = Query("exercise_history", {exercise: "squat"}, {})');
  assert.deepEqual(g.removed.map((r) => r.split(":")[0]), ["s1", "tip", "hn"]);
  assert.equal(g.fatal, null);
  assert.match(guardProgram('root = Screen("A", "b", [hn])\nhn = HealthNote()', "my knee hurts").program, /hn = HealthNote\(\)/);
  const w = guardProgram('root = Screen(plan.day, "", [p, fin, go])\nplan = Query("get_today_plan", {}, {})\np = WorkoutProgress(plan)\nfin = Button("Finish workout", Action([@ToAssistant("Finish my workout")]), "secondary")\ngo = Button("Go", Action([@Run(nothing)]))', "today");
  assert.equal(w.program, 'root = Screen(plan.day, "", [p])\nplan = Query("get_today_plan", {}, {})\np = WorkoutProgress(plan)');
  assert.match(guardProgram('root = Screen("A", "", [x])\nx = Text(q.a)\nq = Query("make_stuff", {}, {})', "hi").fatal ?? "", /make_stuff/);
  assert.match(guardProgram('a = Text("hi")', "hi").fatal ?? "", /root/);
  assert.match(guardProgram('root = Screen("A", "", [a, b])\na = Text("hi")', "hi").fatal ?? "", /b, never defined/);
  // The program a model writes in program_draft is data, not a typed Stat: it stays.
  const prog = 'root = Screen(d.screenTitle, d.subtitle, [e])\nd = Query("program_draft", {name: "X", days: [{name: "A", lifts: ["Goblet Squat 3x10"]}]}, {days: []})\ne = ProgramEditor(d, $edit, doEdit, doSave)';
  assert.equal(guardProgram(prog, "build me a program").program, prog);
  // An edit patch may use blocks of the screen it changes.
  assert.equal(guardProgram('root = Screen("A", "", [a, b])', "add b", 'a = Text(q.x)\nb = Text(q.y)').fatal, null);
  assert.equal(dropRef("root = S([a, x, b])\nc = L([x])", "x"), "root = S([a, b])\nc = L([])");
  // Pain with no health line: added first. Not on a widget.
  const pain = guardProgram('root = Screen(c.screenTitle, c.subtitle, [card])\nc = Query("plan_adjustment", {drop: ["Bench Press"]}, {})\ncard = AdjustCard(c, Action([@Run(c)]))', "my shoulder hurts", "", true, "adjust");
  assert.match(pain.program, /^root = Screen\(c\.screenTitle, c\.subtitle, \[safety, card\]\)/m);
  assert.match(pain.program, /^safety = HealthNote\(\)$/m);
  assert.equal(pain.fatal, null);
  assert.match(guardProgram('root = Screen("A", "", [x])\nx = Text(q.a)\nq = Query("weekly_volume", {}, {})', "only 20 minutes left", "", true, "adjust").fatal ?? "", /plan_adjustment/);
  // Widgets: forbidden blocks go, root must be Widget(s), and a two-widget reply splits by what each uses.
  const wg = guardProgram('root = Widgets([a])\nq = Query("weekly_volume", {}, {})\na = Widget(q.screenTitle, q.label, [bars, more])\nbars = MuscleVolume(q)\nmore = FollowUps(["x"])', "put my volume on my home page", "", true, "widget");
  assert.doesNotMatch(wg.program, /FollowUps/);
  assert.equal(wg.fatal, null);
  assert.match(guardProgram('root = Screen("A", "", [x])\nx = WeekStrip(q)\nq = Query("weekly_volume", {}, {})', "put it on my home page", "", true, "widget").fatal ?? "", /Widgets/);
  const two = 'root = Widgets([sq, wk])\nh = Query("exercise_history", {exercise: "squat"}, {})\nsq = Widget(h.screenTitle, h.subtitle, [chart])\nchart = ProgressChart(h)\nv = Query("weekly_volume", {}, {})\nwk = Widget(v.screenTitle, "Sets: \\"chart\\"", [StatRow([Stat(v.stats.sets)])])';
  assert.deepEqual(splitWidgets(two), [
    'root = Widget(h.screenTitle, h.subtitle, [chart])\nh = Query("exercise_history", {exercise: "squat"}, {})\nchart = ProgressChart(h)',
    'root = Widget(v.screenTitle, "Sets: \\"chart\\"", [StatRow([Stat(v.stats.sets)])])\nv = Query("weekly_volume", {}, {})',
  ]);
  const fin = guardProgram('root = Screen(a.screenTitle, a.subtitle, [list, timer, more])\na = Query("next_session_advice", {}, {})\nlist = AdviceList(a)\ntimer = RestTimer()\nmore = FollowUps(["Apply to my program", "Show my last workout"])', "What should I change next time?");
  assert.doesNotMatch(fin.program, /RestTimer|Apply to my program/);
  assert.match(fin.program, /more = FollowUps\(\["Show my last workout"\]\)/);
  // A stray RestTimer: inline on a screen with no set list, or a second one on the workout screen.
  const stray = guardProgram('root = Screen(h.screenTitle, "", [chart, side])\nh = Query("exercise_history", {exercise: "squat"}, {})\nchart = ProgressChart(h)\nside = Section("Rest", [RestTimer(90), Stat(h.stats.best)])', "squat progress");
  assert.match(stray.program, /^side = Section\("Rest", \[Stat\(h\.stats\.best\)\]\)$/m);
  const twice = guardProgram('root = Screen(plan.day, "", [log, t1, t2])\nplan = Query("get_today_plan", {}, {})\nlog = SetLogger(plan)\nt1 = RestTimer()\nt2 = RestTimer(120)', "today");
  assert.equal(twice.program, 'root = Screen(plan.day, "", [log, t1])\nplan = Query("get_today_plan", {}, {})\nlog = SetLogger(plan)\nt1 = RestTimer()');
  const inline = guardProgram('root = Screen(plan.day, "", [Columns([log], [prog, RestTimer()])])\nplan = Query("get_today_plan", {}, {})\nlog = SetLogger(plan)\nprog = WorkoutProgress(plan)', "today");
  assert.match(inline.program, /\[prog, RestTimer\(\)\]/);
  assert.match(useToolTitle('root = Widgets([w])\nlast = Query("session_detail", {ago: 0}, {})\nw = Widget(last.title, last.subtitle, [d])'), /w = Widget\(last\.screenTitle, last\.subtitle/);
  // W1b (day 8): the chart listed instead of its widget.
  const listedChart = 'root = Widgets([squatChart, thisWeek])\nh = Query("exercise_history", {exercise: "squat"}, {})\nsquatChart = ProgressChart(h)\nsquat = Widget(h.screenTitle, h.subtitle, [squatChart])\nw = Query("weekly_volume", {}, {})\nthisWeek = Widget(w.screenTitle, w.volumeLabel, [MuscleVolume(w, "trained")])';
  assert.deepEqual(splitWidgets(listedChart).map((p) => p.split("\n")[0]), ["root = Widget(h.screenTitle, h.subtitle, [squatChart])", 'root = Widget(w.screenTitle, w.volumeLabel, [MuscleVolume(w, "trained")])']);
  assert.equal(toScreen(toWidget('root = Screen("A", "", [x])')), 'root = Screen("A", "", [x])');
}

// Every catalog exercise has a movement sketch, and every sketch builds with reachable limbs.
const catalog = JSON.parse(readFileSync(new URL("../data/exercises.json", import.meta.url), "utf8")).exercises as { id: string; sketch?: string }[];
for (const e of catalog) {
  assert.ok(e.sketch, `${e.id} has no sketch`);
  assert.ok((PATTERNS as readonly string[]).includes(e.sketch.split(":")[0]), `${e.id}: unknown sketch ${e.sketch}`);
  assert.match(sketchSvg(e.sketch, "bar"), /<animate |sk__arrow--hold/, `${e.id}: sketch neither moves nor shows a hold`);
}
assert.equal(parseSketch("nonsense").pattern, "generic");
assert.deepEqual(sketchProblems(), []);
// ── Pain is handled in code: body parts from the words, lifts ruled out by the map, the guard passes it on ──
assert.deepEqual(painParts("My knee hurts, what can I do on leg day?"), ["knee"]);
assert.deepEqual(painParts("How do I squat with my knees out?"), []);
assert.deepEqual(bodyParts("knee"), ["knee"]);
assert.deepEqual(painParts("lower back is sore and my shoulder aches"), ["shoulder", "lower back"]);
const lift = (id: string) => catalog.find((e: { id: string }) => e.id === id);
for (const id of ["sumo-deadlift", "back-squat", "leg-extension", "bulgarian-split-squat", "leg-press"]) assert.ok(hurts(lift(id), ["knee"]), id);
for (const id of ["romanian-deadlift", "lying-leg-curl", "hip-thrust", "bench-press"]) assert.ok(!hurts(lift(id), ["knee"]), id);
assert.ok(hurts(lift("overhead-press"), ["shoulder"]) && hurts(lift("deadlift"), ["lower back"]));
{
  const knee = guardProgram('root = Screen("A", [l])\nalts = Query("search_exercises", {muscle: "Quads"}, {results: []})\nl = SwapList(alts)', "my knee hurts, swap squats");
  assert.match(knee.program, /Query\("search_exercises", \{pain: "knee", muscle: "Quads"\}/);
  // "for legs" with a sore knee: leg lifts that spare the knee, not every lift that does.
  const legs = guardProgram('root = Screen("A", [l])\nalts = Query("search_exercises", {}, {results: []})\nl = SwapList(alts)', "My knee hurts, what can I do for legs?");
  assert.match(legs.program, /Query\("search_exercises", \{muscle: "legs", pain: "knee"\}/);
  assert.doesNotMatch(guardProgram('root = Screen("A", [l])\nalts = Query("search_exercises", {}, {results: []})\nl = SwapList(alts)', "My knee hurts on leg press").program, /muscle:/);
  const plain = guardProgram('root = Screen("A", [l])\nalts = Query("search_exercises", {muscle: "Quads"}, {results: []})\nl = SwapList(alts)', "quad exercises");
  assert.doesNotMatch(plain.program, /pain:/);
}

console.log("program-text and sketches: ok");
