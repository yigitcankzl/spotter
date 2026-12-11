import OpenAI from "openai";
import { changedStatements, completeStatements, extractProgram, splitStatements, statementNames } from "@/lib/program-text";
import { buildSystemPrompt, PROGRAM_REQUEST, type ReplyKind } from "@/lib/prompt";
import { STREAM_ERROR } from "@/lib/program-text";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_QUESTION = 400;
const MAX_PROGRAM = 12000;
/** Whole request to the model, and the longest silence between two chunks. */
const TOTAL_MS = 90_000;
const IDLE_MS = 30_000;

let client: OpenAI | null = null;
function getClient() {
  if (!client) {
    const apiKey = process.env.OPENUI_LLM_API_KEY;
    if (!apiKey) throw new Error("OPENUI_LLM_API_KEY is not set");
    client = new OpenAI({ apiKey, baseURL: process.env.OPENUI_LLM_API_BASE || undefined });
  }
  return client;
}

let calls = 0;

// ponytail: in-memory limits per server instance; a shared store (KV/Redis) if the demo gets real traffic.
const PER_IP = Number(process.env.SPOTTER_LIMIT_PER_IP_HOUR || 40);
const PER_HOUR = Number(process.env.SPOTTER_LIMIT_PER_HOUR || 400);
const HOUR = 3_600_000;
const seen = new Map<string, number[]>();
let recent: number[] = [];
function limited(req: Request): string | null {
  const now = Date.now();
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "local";
  const mine = (seen.get(ip) || []).filter((t) => now - t < HOUR);
  recent = recent.filter((t) => now - t < HOUR);
  if (mine.length >= PER_IP) return "You've asked a lot this hour. Try again later; workout mode and pinned screens still work.";
  if (recent.length >= PER_HOUR) return "The demo is busy right now. Try again in a few minutes; workout mode and pinned screens still work.";
  mine.push(now);
  recent.push(now);
  seen.set(ip, mine);
  if (seen.size > 5000) seen.clear();
  return null;
}

export async function POST(req: Request) {
  const busy = limited(req);
  if (busy) return Response.json({ error: busy }, { status: 429 });
  let body: { question?: unknown; current?: unknown; todayLabel?: unknown; program?: unknown; retry?: unknown; kind?: unknown; workout?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const question = typeof body.question === "string" ? body.question.trim().slice(0, MAX_QUESTION) : "";
  if (!question) return Response.json({ error: "Ask a question" }, { status: 400 });
  const current = typeof body.current === "string" ? body.current.slice(0, MAX_PROGRAM) : "";
  const todayLabel =
    typeof body.todayLabel === "string" && body.todayLabel.length < 40
      ? body.todayLabel
      : new Date().toDateString();

  // The log lives in the browser, so the browser sends the active program as one line of context.
  const program =
    typeof body.program === "string" && body.program.length < 3000 ? body.program : "The lifter runs the demo program.";
  // One automatic retry after a reply the app could not use: say what was wrong.
  const retry = typeof body.retry === "string" ? body.retry.slice(0, 300) : "";
  const programMode = PROGRAM_REQUEST.test(question) || current.includes('"program_draft"');
  // What the reply is for: a screen, a home widget, or a change made inside workout mode.
  const kind: ReplyKind = body.kind === "widget" || body.kind === "adjust" ? body.kind : "screen";
  const workout = typeof body.workout === "string" && body.workout.length < 3000 ? body.workout : "";
  const system = await buildSystemPrompt({ todayLabel, edit: Boolean(current), program, programMode, kind, workout });
  const ask = retry ? `${question}\n\n(Your previous reply could not be shown: ${retry}. Write it again, following the rules.)` : question;
  const user = current
    ? `CURRENT screen program:\n\`\`\`openui-lang\n${current}\n\`\`\`\n\nRequest: ${ask}`
    : ask;
  const abort = new AbortController();
  const total = setTimeout(() => abort.abort(), TOTAL_MS);
  req.signal.addEventListener("abort", () => abort.abort());

  let stream;
  try {
    stream = await getClient().chat.completions.create(
      {
        model: process.env.OPENUI_LLM_MODEL || "qwen3-next-80b-instruct",
        stream: true,
        temperature: 0.2,
        max_tokens: 2000,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      },
      { signal: abort.signal },
    );
  } catch (err) {
    clearTimeout(total);
    const status = (err as { status?: number }).status ?? 502;
    console.error(`[spotter] model request failed (${status})`);
    return Response.json({ error: "The model is unavailable right now. Try again in a moment." }, { status: 502 });
  }
  calls++;
  const n = calls;
  const mode = `${kind}${current ? " edit" : ""}`;
  console.log(`[spotter] model call #${n} (${mode}): ${question.slice(0, 80)}`);

  const encoder = new TextEncoder();
  const out = new ReadableStream<Uint8Array>({
    async start(controller) {
      let reply = "";
      // Edits: pass on finished statements only, and only those that differ from the current
      // screen, so the browser receives a real patch even when the model repeats lines.
      let seen = 0;
      const sent: string[] = [];
      const forward = (final: boolean) => {
        const program = extractProgram(reply);
        const stmts = splitStatements(final ? program : completeStatements(program));
        const fresh = stmts.slice(seen);
        seen = stmts.length;
        for (const st of changedStatements(current, fresh)) {
          sent.push(st);
          controller.enqueue(encoder.encode(st + "\n"));
        }
      };
      let idle = setTimeout(() => abort.abort(), IDLE_MS);
      try {
        for await (const chunk of stream) {
          clearTimeout(idle);
          idle = setTimeout(() => abort.abort(), IDLE_MS);
          const text = chunk.choices?.[0]?.delta?.content;
          if (!text) continue;
          reply += text;
          if (current) forward(false);
          else controller.enqueue(encoder.encode(text));
        }
        if (current) forward(true);
        const names = statementNames(extractProgram(reply));
        console.log(
          current
            ? `[spotter] reply #${n} (edit): model wrote ${names.length} statements, sent ${sent.length} changed (current screen has ${statementNames(current).length}): ${sent.map((x) => statementNames(x)[0]).join(", ")}`
            : `[spotter] reply #${n} (new): ${names.length} statements: ${names.join(", ")}`,
        );
      } catch (err) {
        // A provider error or a timeout mid-reply: tell the browser, so it shows an error, not half a screen.
        console.error(`[spotter] reply #${n} failed mid-stream: ${abort.signal.aborted ? "timeout" : (err as Error).message}`);
        controller.enqueue(encoder.encode(`\n${STREAM_ERROR}${abort.signal.aborted ? "timeout" : "provider"}\n`));
      } finally {
        clearTimeout(idle);
        clearTimeout(total);
        controller.close();
      }
    },
    cancel() {
      stream.controller?.abort();
    },
  });

  return new Response(out, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
