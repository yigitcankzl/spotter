// Helpers for the OpenUI Lang text the model returns.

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

const EDIT_START =
  /^(make|change|swap|replace|switch|remove|drop|delete|hide|add|include|put|move|sort|only|just|use|shorten|keep|instead|without|also|and|but|less|more|fewer|bigger|smaller|shorter|longer|undo|rename|show (me )?(only|just|more|less|fewer|\d+))\b/;
const EDIT_ANYWHERE = /\b(this screen|this one|instead|shorter|longer|on here|to this)\b/;
const QUESTION_START = /^(what|how|when|why|which|who|where|compare|plan|my|i|i'm|im|is|am|are|do|did|does|should|show me my|give me|tell me)\b/;

/**
 * New screen or edit of the open one, decided by the wording. "make it shorter" and
 * "swap squats" edit; questions ("what did I do last time?") open a new screen.
 * ponytail: keyword heuristic, a tiny classifier call if real users phrase edits differently.
 */
export function intentOf(question: string, hasScreen: boolean): "new" | "edit" {
  if (!hasScreen) return "new";
  const q = question.toLowerCase().trim();
  if (EDIT_ANYWHERE.test(q)) return "edit";
  if (QUESTION_START.test(q)) return "new";
  return EDIT_START.test(q) ? "edit" : "new";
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
  out[i] = out[i].replace(/\]\s*\)\s*$/, `${/\[\s*$/.test(out[i].replace(/\]\s*\)\s*$/, "")) ? "" : ", "}${unplaced.join(", ")}])`);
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
const TITLED_TOOLS = ["exercise_history", "weekly_volume", "personal_records", "session_detail", "workout_summary", "search_exercises", "swap_options", "form_guide"];

/**
 * The title is data when one tool answers the screen: a literal title the model typed is replaced
 * with that Query's screenTitle ("Quads without squats or lunges", "Finish Lower B"). A screen
 * that combines several titled Queries (a comparison) keeps the model's wording.
 */
export function useToolTitle(program: string): string {
  const titled = [...program.matchAll(/^\s*(\w+)\s*=\s*Query\("([\w_]+)"/gm)].filter(([, , tool]) => TITLED_TOOLS.includes(tool));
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
