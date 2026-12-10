import OpenAI from "openai";
import { changedStatements, completeStatements, extractProgram, splitStatements, statementNames } from "@/lib/program-text";
import { buildSystemPrompt } from "@/lib/prompt";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_QUESTION = 400;
const MAX_PROGRAM = 12000;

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

export async function POST(req: Request) {
  let body: { question?: unknown; current?: unknown; todayLabel?: unknown };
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

  const system = await buildSystemPrompt({ todayLabel, edit: Boolean(current) });
  const user = current
    ? `CURRENT screen program:\n\`\`\`openui-lang\n${current}\n\`\`\`\n\nRequest: ${question}`
    : question;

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
      { signal: req.signal },
    );
  } catch (err) {
    const status = (err as { status?: number }).status ?? 502;
    console.error(`[spotter] model request failed (${status})`);
    return Response.json({ error: "The model is unavailable right now. Try again in a moment." }, { status: 502 });
  }
  calls++;
  const n = calls;
  const mode = current ? "edit" : "new";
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
      try {
        for await (const chunk of stream) {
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
      } catch {
        controller.enqueue(encoder.encode("\n"));
      } finally {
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
