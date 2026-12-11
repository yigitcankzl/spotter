// Self-check for the program-text helpers: `node scripts/check-text.ts`
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PATTERNS, parseSketch, sketchProblems, sketchSvg } from "../src/lib/movements.ts";
import { guardProgram, dropRef, adoptOrphans, listSectionChild, refreshPlanAfterSwap, useToolTitle, changedStatements, fixPlanTitle, hoistQueries, splitStatements, completeStatements, intentOf, statementNames } from "../src/lib/program-text.ts";

const edits = ["make it shorter", "swap squats", "show 8 weeks instead", "add deadlift", "can you make this shorter", "remove the chart"];
const fresh = ["what did I do last time?", "plan a 30-min workout, I'm short on time", "compare my squat and deadlift", "what are my PRs?", "my knee hurts", "how do I squat?", "How's my bench going?"];
for (const q of edits) assert.equal(intentOf(q, true), "edit", q);
for (const q of fresh) assert.equal(intentOf(q, true), "new", q);
assert.equal(intentOf("make it shorter", false), "new");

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
console.log("program-text and sketches: ok");
