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
