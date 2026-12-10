// Self-check for the program-text helpers: `node scripts/check-text.ts`
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PATTERNS, parseSketch, sketchProblems, sketchSvg } from "../src/lib/movements.ts";
import { adoptOrphans, listSectionChild, refreshPlanAfterSwap, useToolTitle, changedStatements, fixPlanTitle, hoistQueries, splitStatements, completeStatements, intentOf, statementNames } from "../src/lib/program-text.ts";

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
