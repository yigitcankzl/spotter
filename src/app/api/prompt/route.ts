import { buildSystemPrompt } from "@/lib/prompt";

export const dynamic = "force-dynamic";

/** Development only: shows the generated system prompt. */
export async function GET(req: Request) {
  if (process.env.NODE_ENV === "production") return new Response("Not found", { status: 404 });
  const edit = new URL(req.url).searchParams.has("edit");
  const prompt = await buildSystemPrompt({ todayLabel: new Date().toDateString(), edit });
  return new Response(prompt, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
