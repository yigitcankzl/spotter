// Helpers for the OpenUI Lang text the model returns.

import { painParts } from "./pain";

/** Take the code out of a model reply: strip ``` fences and any prose around them. */
export function extractProgram(raw: string): string {
  const fence = raw.match(/```[a-zA-Z-]*\n([\s\S]*?)(```|$)/);
  const body = fence ? fence[1] : raw;
  return body
    .split("\n")
    .filter((l) => !/^\s*```/.test(l))
    .join("\n")
    .trim();
}

/**
 * Drop duplicate Query statements (same tool, same args) and point their references at the first one.
 * Works around https://github.com/thesysdev/openui/issues/1821, where two queries that share one
 * in-flight request can lose the response.
 */
export function dedupeQueries(program: string): string {
  const lines = program.split("\n");
  const seen = new Map<string, string>();
  const renames = new Map<string, string>();
  const kept: string[] = [];
  for (const line of lines) {
    const m = line.match(/^\s*([A-Za-z_][\w]*)\s*=\s*(Query\(.*\))\s*$/);
    if (m) {
      const [, name, rhs] = m;
      const key = rhs.replace(/\s+/g, "");
      const first = seen.get(key);
      if (first && first !== name) {
        renames.set(name, first);
        continue;
      }
      seen.set(key, name);
    }
    kept.push(line);
  }
  if (!renames.size) return program;
  return kept
    .map((line) => {
      let out = line;
      for (const [from, to] of renames) out = out.replace(new RegExp(`(?<![\\w$."])${from}(?![\\w"])`, "g"), to);
      return out;
    })
    .join("\n");
}

/** First string argument of root = Screen("...") if it is a literal, for naming pins. */
export function screenTitle(program: string): string | null {
  const m = program.match(/^\s*root\s*=\s*Screen\(\s*"([^"]{1,60})"/m);
  return m ? m[1] : null;
}

/**
 * The prefix of a streaming program that ends on a finished statement: cut at the last newline
 * outside any string or bracket. Rendering only finished statements lets their Queries run
 * while the rest is still streaming.
 */
export function completeStatements(text: string): string {
  let depth = 0;
  let inStr = false;
  let cut = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (c === "\\") i++;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") depth = Math.max(0, depth - 1);
    else if (c === "\n" && depth === 0) cut = i;
  }
  return text.slice(0, cut);
}

/** Split a program into statements (a statement may span several lines inside brackets). */
export function splitStatements(program: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let inStr = false;
  let from = 0;
  for (let i = 0; i <= program.length; i++) {
    const c = program[i];
    if (inStr) {
      if (c === "\\") i++;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") depth = Math.max(0, depth - 1);
    else if ((c === "\n" && depth === 0) || i === program.length) {
      out.push(program.slice(from, i));
      from = i + 1;
    }
  }
  return out.map((x) => x.trim()).filter(Boolean);
}

/** Statements of `patch` that differ from the same-named statement in `current`. */
export function changedStatements(current: string, patch: string[]): string[] {
  const norm = (x: string) => x.replace(/\s+/g, "");
  const before = new Map(splitStatements(current).map((st) => [statementNames(st)[0], norm(st)]));
  return patch.filter((st) => before.get(statementNames(st)[0]) !== norm(st));
}

/** Statement names in a program, in order (for logging what an edit patch touched). */
export function statementNames(program: string): string[] {
  return [...program.matchAll(/^\s*(\$?[A-Za-z_][\w]*)\s*=/gm)].map((m) => m[1]);
}

/**
 * Keep blocks the model wrote but forgot to place: a bare `FollowUps([...])` line gets a name,
 * and any named component statement that nothing references is added to root's children.
 */
export function adoptOrphans(program: string): string {
  let n = 0;
  const out = program.split("\n").map((line) => (/^[A-Z][A-Za-z]*\(/.test(line) ? `extra${++n} = ${line}` : line));
  const text = out.join("\n");
  const unplaced = [...text.matchAll(/^([a-zA-Z_]\w*)\s*=\s*([A-Z][A-Za-z]*)\(/gm)]
    .filter(([, name, comp]) => name !== "root" && !["Query", "Mutation", "Action", "Screen"].includes(comp))
    .map(([, name]) => name)
    .filter((name) => !new RegExp(`^(?!${name}\\s*=).*\\b${name}\\b`, "m").test(text));
  if (!unplaced.length) return text;
  const i = out.findIndex((l) => /^root\s*=/.test(l));
  if (i < 0 || !/\]\s*\)\s*$/.test(out[i])) return text;
  // A safety note the model forgot to place goes first; everything else at the end.
  const isHealth = (name: string) => new RegExp(`^${name}\\s*=\\s*HealthNote\\(`, "m").test(text);
  const first = unplaced.filter(isHealth);
  const last = unplaced.filter((n) => !isHealth(n));
  if (last.length) out[i] = out[i].replace(/\]\s*\)\s*$/, `${/\[\s*$/.test(out[i].replace(/\]\s*\)\s*$/, "")) ? "" : ", "}${last.join(", ")}])`);
  if (first.length) out[i] = out[i].replace(/\[\s*/, (m) => `[${first.join(", ")}${/\[\s*\]/.test(out[i]) ? "" : ", "}`);
  return out.join("\n");
}

/** A workout screen's title is data (the program day): replace a literal the model typed. */
export function fixPlanTitle(program: string): string {
  const plan = program.match(/^(\w+)\s*=\s*Query\("get_today_plan"/m)?.[1];
  if (!plan || !program.includes("SetLogger(")) return program;
  return program.replace(/^(root\s*=\s*Screen\()\s*"[^"]*"/m, `$1${plan}.day`);
}

/**
 * Move a Query written inline (e.g. FormGuide(Query(...))) into its own statement: the runtime
 * only runs Queries that are statements.
 */
export function hoistQueries(program: string): string {
  const lines = program.split("\n");
  const added: string[] = [];
  const out = lines.map((line) => {
    if (/^\s*[\w$]+\s*=\s*Query\(/.test(line)) return line;
    let result = line;
    for (;;) {
      const start = result.search(/\bQuery\(/);
      if (start < 0) break;
      let depth = 0;
      let inStr = false;
      let end = -1;
      for (let i = start + 5; i < result.length; i++) {
        const c = result[i];
        if (inStr) {
          if (c === "\\") i++;
          else if (c === '"') inStr = false;
        } else if (c === '"') inStr = true;
        else if (c === "(") depth++;
        else if (c === ")" && --depth === 0) {
          end = i;
          break;
        }
      }
      if (end < 0) break;
      const name = `q${added.length + 1}`;
      added.push(`${name} = ${result.slice(start, end + 1)}`);
      result = result.slice(0, start) + name + result.slice(end + 1);
    }
    return result;
  });
  return added.length ? [...out, ...added].join("\n") : program;
}

/**
 * A swap changes today's plan, so every Action that runs the swap_exercise Mutation also reruns
 * the get_today_plan Query. An edit that adds a SwapList under the workout often wires only
 * Action([@Run(swapEx)]); without this the list above it stays stale. Run on the merged program,
 * because an edit patch alone doesn't contain the plan Query.
 */
export function refreshPlanAfterSwap(program: string): string {
  const plan = program.match(/^\s*(\w+)\s*=\s*Query\("get_today_plan"/m)?.[1];
  if (!plan) return program;
  const swaps = [...program.matchAll(/^\s*(\w+)\s*=\s*Mutation\("swap_exercise"/gm)].map((m) => m[1]);
  let out = program;
  for (const m of swaps) {
    out = out.replace(new RegExp(`Action\\(\\[([^\\]]*@Run\\(${m}\\)[^\\]]*)\\]\\)`, "g"), (whole, inner: string) =>
      new RegExp(`@Run\\(${plan}\\)`).test(inner) ? whole : `Action([${inner}, @Run(${plan})])`,
    );
  }
  return out;
}

/** Tools whose result carries a screenTitle. */
const TITLED_TOOLS = ["program_draft", "exercise_history", "weekly_volume", "personal_records", "session_detail", "workout_summary", "search_exercises", "swap_options", "form_guide"];

/**
 * The title is data when one tool answers the screen: a literal title the model typed is replaced
 * with that Query's screenTitle ("Quads without squats or lunges", "Finish Lower B"). A screen
 * that combines several titled Queries (a comparison) keeps the model's wording.
 */
export function useToolTitle(program: string): string {
  const titled = [...program.matchAll(/^\s*(\w+)\s*=\s*Query\("([\w_]+)"/gm)].filter(([, , tool]) => TITLED_TOOLS.includes(tool));
  // A widget titled with a tool's program-day field (last.title is "Upper B") gets that tool's screen title.
  for (const [, q] of titled) program = program.replace(new RegExp(`(=\\s*Widget\\()\\s*${q}\\.title\\b`, "g"), `$1${q}.screenTitle`);
  if (titled.length !== 1 || /Query\("get_today_plan"/.test(program)) return program;
  const q = titled[0][1];
  // A typed title, or the tool's program-day field (last.title is "Upper B", not a screen title).
  return program.replace(new RegExp(`^(\\s*root\\s*=\\s*Screen\\()\\s*(?:"(?:[^"\\\\]|\\\\.)*"|${q}\\.title\\b)`, "m"), `$1${q}.screenTitle`);
}

/**
 * Section's children must be a list. The model sometimes passes one block, Section("T", SwapList(...)),
 * which fails validation and drops the whole section: wrap it. Handles a name or a call without nested calls.
 */
export const listSectionChild = (program: string) =>
  program.replace(/\bSection\(\s*("(?:[^"\\]|\\.)*")\s*,\s*(?!\[)(\w+(?:\([^()]*\))?)\s*\)/g, "Section($1, [$2])");

/** Small structural repairs applied to every model reply before rendering. */
export const repairProgram = (program: string) =>
  refreshPlanAfterSwap(adoptOrphans(useToolTitle(fixPlanTitle(listSectionChild(hoistQueries(program))))));

/** A subtitle that only repeats the title ("This week" over "This week") says nothing: Screen and Widget leave it out. */
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export function addsToTitle(title: string | undefined, subtitle: string | null | undefined): subtitle is string {
  if (!subtitle) return false;
  const sub = plain(subtitle);
  return !!sub && !` ${plain(title ?? "")} `.includes(` ${sub} `);
}

// ── Guardrails: checks on every model reply before it is shown ──

/** Line the server sends when the model fails mid-reply (provider error or timeout). */
export const STREAM_ERROR = "#spotter-error ";

const PAIN = /\b(hurts?|hurting|pain\w*|injur\w*|sore|ache|aching|tweak\w*|strain\w*|sprain\w*|rehab|niggle|tendon\w*|tendinitis|surgery|physio)\b/i;
/** A training number typed as text: "120 kg", "3 sets", "+5%", "5x5". */
const TRAINING_NUMBER = /\d\s*(kg|kgs|lbs?|reps?|sets?|%|rm\b|e1rm|sessions?|workouts?|weeks?|min|minutes)\b|\d\s*[x×]\s*\d|\b\d{2,}\b/i;
/** Coaching in the model's own words. Technique comes only from form_guide. */
const COACHING = /\b(keep (your|the|a)|make sure|focus on|try to|brace|engage|squeeze|tuck|retract|drive through|push through|don'?t let|warm up|stretch|ice it|rest it|cue|you should|be sure to|avoid)\b/i;

/** Tool names the app runs; anything else is an invalid Query or Mutation. */
export const TOOL_NAMES = [
  "get_today_plan", "list_recent_sessions", "exercise_history", "personal_records", "weekly_volume", "search_exercises", "exercise_info",
  "swap_options", "workout_summary", "session_detail", "form_guide", "log_set", "swap_exercise", "finish_workout",
  "program_draft", "edit_program", "save_program", "plan_adjustment", "apply_adjustment", "undo_adjustment", "next_session_advice", "apply_advice",
];

/** Follow-up chips that are really button presses. */
const ACTION_WORDS = /^\s*(apply|save|finish|undo|use this program|start (my )?workout)\b/i;

/** What a reply is for. A widget lives on the home page; an adjust card lives inside workout mode. */
export type GuardKind = "screen" | "widget" | "adjust";
/** Blocks that don't belong in a home widget: they act, or they belong to a full screen. */
const NOT_IN_WIDGET = ["FollowUps", "Button", "SetLogger", "RestTimer", "HealthNote", "WorkoutProgress", "ProgramEditor", "WorkoutSummary", "AdjustCard", "AdviceList", "Text", "Note"];

/** Positions of the top-level calls `Name(...)` in one statement, with their string-literal args. */
function calls(stmt: string, names: string[]) {
  const out: { name: string; start: number; end: number; literals: string[]; args: string }[] = [];
  const re = new RegExp(`\\b(${names.join("|")})\\(`, "g");
  for (let m; (m = re.exec(stmt)); ) {
    let depth = 0;
    let inStr = false;
    for (let i = m.index + m[1].length; i < stmt.length; i++) {
      const c = stmt[i];
      if (inStr) {
        if (c === "\\") i++;
        else if (c === '"') inStr = false;
      } else if (c === '"') inStr = true;
      else if (c === "(" || c === "[" || c === "{") depth++;
      else if ((c === ")" || c === "]" || c === "}") && --depth === 0) {
        const args = stmt.slice(m.index + m[1].length + 1, i);
        out.push({ name: m[1], start: m.index, end: i + 1, args, literals: [...args.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1]) });
        break;
      }
    }
  }
  return out;
}

/** Drop a name from every list it appears in: [a, x, b] -> [a, b]. */
export function dropRef(program: string, name: string): string {
  return program
    .replace(new RegExp(`,\\s*${name}\\b(?=\\s*[,\\]])`, "g"), "")
    .replace(new RegExp(`\\[\\s*${name}\\b\\s*,?\\s*`, "g"), "[");
}

/** Add `key: value` first in the args object that `head` (found in st) opens; no trailing comma in an empty one. */
function addArg(st: string, head: string, kv: string): string {
  const at = st.indexOf(head) + head.length;
  return st.slice(0, at) + kv + (/^\s*\}/.test(st.slice(at)) ? "" : ", ") + st.slice(at);
}

/** A time budget in the lifter's words: "45 minutes", "a 45-min workout", "an hour". 0 when none. */
export function minutesIn(question: string): number {
  const m = question.match(/\b(\d{2,3})\s*-?\s*(?:min|mins|minutes?)\b/i);
  if (m) return +m[1] >= 10 && +m[1] <= 180 ? +m[1] : 0;
  return /\b(?:an|one|1) hour\b/i.test(question) ? 60 : 0;
}

const GEAR = String.raw`(?:dumbbells?|barbells?|kettlebells?|cables?|machines?|(?:resistance )?bands?|pull.?up bar|dip bars?|bench)`;
/** Equipment limits in the lifter's words ("dumbbells only", "no barbell", "bodyweight"); "" when they set none. */
export function equipmentIn(question: string): string {
  const re = new RegExp(String.raw`\b(?:(?:only|just|nothing but)\s+(?:an? |some )?${GEAR}|(?:no|without)\s+(?:an? |any )?${GEAR}|${GEAR}\s+only|body ?weight|calisthenics|no equipment)\b`, "gi");
  return [...question.matchAll(re)].map((m) => m[0].toLowerCase()).join(", ");
}

/**
 * The lifter's time and equipment limits go into program_draft, where code fits the days to them:
 * a minute budget in the question always wins, and equipment is added when the model left it out of a
 * new program. Returns the statement unchanged when there is nothing to add.
 */
export function withProgramLimits(st: string, question: string, newProgram: boolean): string {
  const head = st.match(/\bQuery\(\s*"program_draft"\s*,\s*\{/);
  if (!head) return st;
  const put = (s: string, kv: string) => addArg(s, head[0], kv);
  let out = st;
  const minutes = minutesIn(question);
  if (minutes) out = /\bminutes\s*:\s*\d+/.test(out) ? out.replace(/\bminutes\s*:\s*\d+/, `minutes: ${minutes}`) : put(out, `minutes: ${minutes}`);
  const gear = newProgram ? equipmentIn(question) : "";
  if (gear && !/\bequipment\s*:/.test(out)) out = put(out, `equipment: "${gear}"`);
  return out;
}

export interface Guarded {
  program: string;
  /** what was taken out, for the log */
  removed: string[];
  /** a problem that needs the model to write the screen again */
  fatal: string | null;
}

/**
 * Check a model reply before it is shown. Strips what the rules forbid instead of trusting the prompt:
 * literal training numbers in Stat / Text / Note, coaching text, a HealthNote when nobody mentioned
 * pain, Finish / Save buttons next to the blocks that have their own, and actions that run nothing.
 * Unknown tools or a missing root are fatal: the app asks the model once more.
 * `base` is the screen being edited (its statements count as defined).
 */
export function guardProgram(program: string, question: string, base = "", final = true, kind: GuardKind = "screen"): Guarded {
  const removed: string[] = [];
  let fatal: string | null = null;
  const stmts = splitStatements(program);
  const all = base ? `${base}\n${program}` : program;
  const defined = new Set(statementNames(all));
  const runnable = new Set([...all.matchAll(/^\s*(\w+)\s*=\s*(?:Query|Mutation)\(/gm)].map((m) => m[1]));
  const allowHealth = PAIN.test(question) || /HealthNote\(/.test(base);
  const hasOwnFinish = /\b(WorkoutProgress|WorkoutSummary|ProgramEditor)\(/.test(all);
  const drop = new Set<string>();
  const rewrite = new Map<string, string>();

  for (const st of stmts) {
    const name = statementNames(st)[0];
    for (const t of st.matchAll(/\b(?:Query|Mutation)\(\s*"([\w-]+)"/g))
      if (!TOOL_NAMES.includes(t[1])) fatal = `"${t[1]}" is not a tool; use only the listed tools`;
    if (!name) continue;
    const [top] = calls(st.slice(st.indexOf("=") + 1), ["\\w+"]);
    const comp = top?.name ?? "";
    const lits = top?.literals ?? [];
    let why = "";
    if (comp === "Stat" && !/^\s*[\w$]+\.stats\./.test(top.args)) {
      // Stat(label, value, hint): the value must be data, not something the model typed.
      const value = top.args.split(",")[1]?.trim() ?? "";
      if (/^"|^-?\d/.test(value) || lits.some((l) => TRAINING_NUMBER.test(l))) why = "typed number in a Stat";
    } else if ((comp === "Text" || comp === "Note") && lits.some((l) => TRAINING_NUMBER.test(l))) why = `typed number in a ${comp}`;
    else if ((comp === "Text" || comp === "Note") && lits.some((l) => COACHING.test(l))) why = `coaching text in a ${comp}`;
    else if (comp === "Note" && /^\s*"tip"/.test(top.args)) why = "a tip Note";
    else if (comp === "HealthNote" && !allowHealth) why = "HealthNote without pain";
    else if (comp === "Button" && hasOwnFinish && /^\s*"[^"]*\b(finish|save|done)\b/i.test(top.args)) why = "a second Finish or Save button";
    if (!why && kind === "widget" && NOT_IN_WIDGET.includes(comp)) why = `${comp} in a home widget`;
    // The rest timer belongs next to the set list; on other screens it would only float over them.
    if (!why && comp === "RestTimer" && !/\bSetLogger\(/.test(all)) why = "RestTimer without a set list";
    if (!why && comp === "FollowUps") {
      // A follow-up that repeats a button ("Apply to my program") would send it as a question.
      const keep = lits.filter((l) => !ACTION_WORDS.test(l));
      if (!keep.length) why = "FollowUps that only repeat buttons";
      else if (keep.length < lits.length) {
        rewrite.set(name, st.replace(/\[[^\]]*\]/, `[${keep.map((l) => `"${l}"`).join(", ")}]`));
        removed.push(`${name}: follow-ups that repeat a button`);
      }
    }
    if (why) {
      drop.add(name);
      removed.push(`${name}: ${why}`);
    }
    // Time and equipment: code fits the program to them, so program_draft must get what the lifter said.
    const limited = withProgramLimits(st, question, !base);
    if (limited !== st) {
      rewrite.set(name, limited);
      removed.push(`${name}: added the lifter's limits to program_draft`);
    }
    // Pain: the lifts to leave out are decided by the tools from the body part; make sure they get it.
    const sore = painParts(question);
    const q = sore.length ? st.match(/\bQuery\(\s*"(search_exercises|swap_options|plan_adjustment)"\s*,\s*\{/) : null;
    if (q && !/\bpain\s*:/.test(st)) {
      rewrite.set(name, addArg(st, q[0], `pain: "${sore.join(", ")}"`));
      removed.push(`${name}: added pain: ${sore.join(", ")}`);
    }
    // "My knee hurts, what can I do for legs?": the list is leg lifts that spare the knee, not every lift that does.
    const region = question.match(/\b(legs?|arms?|upper body|lower body|core)\b(?! (?:curl|raise|press|extension|extensions|curls|raises)\b)/i)?.[1].toLowerCase();
    const search = sore.length && region ? (rewrite.get(name) ?? st).match(/\bQuery\(\s*"search_exercises"\s*,\s*\{/) : null;
    if (search && !/\b(muscle|query)\s*:/.test(st)) {
      rewrite.set(name, addArg(rewrite.get(name) ?? st, search[0], `muscle: "${region}"`));
      removed.push(`${name}: added muscle: ${region}`);
    }
  }

  let out = stmts
    .filter((st) => !drop.has(statementNames(st)[0] ?? ""))
    .map((st) => rewrite.get(statementNames(st)[0] ?? "") ?? st)
    .join("\n");
  // "Fit each day in 45 minutes" on a program screen: if the patch left the draft alone, change it here.
  if (final && base && !/Query\(\s*"program_draft"/.test(program)) {
    const draft = splitStatements(base).find((st) => /^\w+\s*=\s*Query\(\s*"program_draft"/.test(st));
    const limited = draft && withProgramLimits(draft, question, false);
    if (draft && limited !== draft) {
      out = `${out}\n${limited}`;
      removed.push(`${statementNames(draft)[0]}: added the lifter's limits to program_draft`);
    }
  }
  for (const name of drop) out = dropRef(out, name);

  // The rest timer belongs once, next to the set list. A second one, or one written inline where there is
  // no set list (Section("Rest", [RestTimer(90)]) on a progress screen), goes too.
  let timerFree = kind !== "widget" && /\bSetLogger\(/.test(all) && !/\bRestTimer\(/.test(base);
  for (const st of splitStatements(out)) {
    if (!/\bRestTimer\(/.test(st)) continue;
    const name = statementNames(st)[0];
    if (name && new RegExp(`^${name}\\s*=\\s*RestTimer\\(`).test(st)) {
      if (timerFree) timerFree = false;
      else {
        out = dropRef(out.replace(st, "").replace(/\n{2,}/g, "\n"), name);
        removed.push(`${name}: a second RestTimer`);
      }
      continue;
    }
    const fixed = st
      .replace(/RestTimer\([^()]*\)/g, (m) => (timerFree ? ((timerFree = false), m) : "\u0000"))
      .replace(/,\s*\u0000|\u0000\s*,?\s*/g, "");
    if (fixed !== st) {
      out = out.replace(st, fixed);
      removed.push(`${name ?? "a block"}: a RestTimer that doesn't belong`);
    }
  }

  // Actions: keep only steps that run a defined Query/Mutation or talk to the assistant.
  out = out.replace(/Action\(\[([^\]]*)\]\)/g, (whole, inner: string) => {
    const steps = inner.split(/,(?![^()]*\))/).map((x) => x.trim()).filter(Boolean);
    const ok = steps.filter((x) => {
      const run = x.match(/^@Run\((\w+)\)$/);
      if (run) return runnable.has(run[1]);
      return /^@ToAssistant\("[^"]+"\)$/.test(x);
    });
    if (ok.length !== steps.length) removed.push(`action steps: ${steps.filter((x) => !ok.includes(x)).join(" ")}`);
    return `Action([${ok.join(", ")}])`;
  });
  // A Button whose action now does nothing would send its label as a question: drop it.
  for (const st of splitStatements(out)) {
    const name = statementNames(st)[0];
    if (name && /=\s*Button\(.*Action\(\[\]\)/s.test(st)) {
      out = dropRef(out.replace(st, "").replace(/\n{2,}/g, "\n"), name);
      removed.push(`${name}: a button with no valid action`);
    }
  }
  if (final && !base && !/^\s*root\s*=/m.test(out)) fatal = fatal ?? "there was no root = Screen(...) statement";
  if (final && !base && kind === "widget" && !/^\s*root\s*=\s*Widgets?\(/m.test(out)) fatal = fatal ?? "a home page reply needs root = Widgets([...]) with one Widget per item";
  if (final && !base && kind === "adjust" && !(/Query\(\s*"plan_adjustment"/.test(out) && /\bAdjustCard\(/.test(out)))
    fatal = fatal ?? "a change to the workout needs one plan_adjustment Query shown in an AdjustCard";
  // Pain was mentioned and there is no health line: add it, first on the screen.
  if (final && kind !== "widget" && PAIN.test(question) && !/HealthNote\(/.test(all) && !/HealthNote\(/.test(out)) {
    const withNote = out.replace(/^(\s*root\s*=\s*Screen\([^\n]*?\[)(\s*\]?)/m, (_m, head: string, rest: string) => `${head}safety${rest.trim() === "]" ? "]" : ", "}`);
    if (withNote !== out) {
      out = `${withNote}\nsafety = HealthNote()`;
      removed.push("added: HealthNote for a pain question");
    }
  }
  // Every block root lists must exist (an edit may refer to blocks of the screen it changes).
  const kids = out.match(/^\s*root\s*=\s*\w+\(.*\[([^\]]*)\]\s*\)\s*$/m)?.[1];
  for (const n of statementNames(out)) defined.add(n);
  const missing = (kids ?? "").split(",").map((x) => x.trim()).filter((x) => /^\w+$/.test(x) && !defined.has(x));
  if (final && missing.length) fatal = fatal ?? `root lists ${missing.join(", ")}, never defined`;
  return { program: out.trim(), removed, fatal };
}

// ── Home widgets ──

/**
 * Split a home-page reply, root = Widgets([a, b]), into one program per widget: each keeps the
 * statements its widget uses (Queries, blocks), with the widget as its root. root = Widget(...) is one.
 */
export function splitWidgets(program: string): string[] {
  const stmts = splitStatements(program);
  const byName = new Map(stmts.map((st) => [statementNames(st)[0], st]));
  const root = byName.get("root") ?? "";
  if (/^root\s*=\s*Widget\(/.test(root)) return [program];
  const kids = root.match(/^root\s*=\s*Widgets\(\s*\[([^\]]*)\]/)?.[1];
  if (!kids) return [];
  const widgetNames = stmts.filter((st) => /^\w+\s*=\s*Widget\(/.test(st)).map((st) => statementNames(st)[0]);
  const uses = (w: string, name: string) => new RegExp(`[\\[,(]\\s*${name}\\s*[,\\])]`).test((byName.get(w) ?? "").replace(/^[^=]*=/, ""));
  // The model sometimes lists a widget's block (the chart) instead of the widget: take the widget that holds it.
  // A widget it wrote but never listed is kept too.
  const picked = kids
    .split(",")
    .map((x) => x.trim())
    .map((kid) => (widgetNames.includes(kid) ? kid : widgetNames.find((w) => uses(w, kid))))
    .filter((x): x is string => !!x);
  for (const w of widgetNames) if (!picked.includes(w) && !widgetNames.some((o) => o !== w && uses(o, w))) picked.push(w);
  return [...new Set(picked)]
    .map((kid) => {
      const need = new Set<string>();
      const queue = [kid];
      while (queue.length) {
        const n = queue.pop()!;
        if (need.has(n)) continue;
        need.add(n);
        const body = (byName.get(n) ?? "").replace(/^[^=]*=/, "").replace(/"(?:[^"\\]|\\.)*"/g, '""');
        for (const m of body.matchAll(/\$?[A-Za-z_]\w*/g)) if (m[0] !== "root" && byName.has(m[0])) queue.push(m[0]);
      }
      const own = stmts.filter((st) => need.has(statementNames(st)[0]));
      const head = own.find((st) => statementNames(st)[0] === kid)!.replace(new RegExp(`^${kid}\\s*=`), "root =");
      return [head, ...own.filter((st) => statementNames(st)[0] !== kid)].join("\n");
    });
}

/** A pinned screen as a home widget, and a widget opened as a full screen: only the root changes. */
export const toWidget = (program: string) => program.replace(/^(\s*root\s*=\s*)Screen\(/m, "$1Widget(");
export const toScreen = (program: string) => program.replace(/^(\s*root\s*=\s*)Widget\(/m, "$1Screen(");
