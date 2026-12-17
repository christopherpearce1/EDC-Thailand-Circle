import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { db } from "./db";

const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
let client: Anthropic | null = null;
export const aiEnabled = () => !!process.env.ANTHROPIC_API_KEY;

/** Calls Claude with a forced tool so the reply is structured JSON matching `schema`. */
export async function aiJson<T>(opts: {
  route: string; circleId?: string | null; system: string; prompt: string;
  schema: Record<string, unknown>; maxTokens?: number; timeoutMs?: number;
}): Promise<T> {
  if (!aiEnabled()) throw new Error("AI disabled");
  if (opts.circleId) {
    const since = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await db().from("ai_usage").select("id", { count: "exact", head: true }).eq("circle_id", opts.circleId).gte("at", since);
    if ((count ?? 0) > 150) throw new Error("AI rate limit for this circle");
  }
  client ??= new Anthropic();
  let ok = false, usage: { input_tokens?: number; output_tokens?: number } = {};
  try {
    const res = await client.messages.create({
      model: MODEL, max_tokens: opts.maxTokens ?? 4000, system: opts.system,
      tools: [{ name: "answer", description: "Return the answer", input_schema: opts.schema as Anthropic.Tool.InputSchema }],
      tool_choice: { type: "tool", name: "answer" },
      messages: [{ role: "user", content: opts.prompt }],
    }, { timeout: opts.timeoutMs ?? 60_000, maxRetries: 1 });
    usage = res.usage;
    const block = res.content.find((b) => b.type === "tool_use");
    if (!block || block.type !== "tool_use") throw new Error("No structured output");
    ok = true;
    return block.input as T;
  } finally {
    await db().from("ai_usage").insert({ circle_id: opts.circleId ?? null, route: opts.route, input_tokens: usage.input_tokens ?? null, output_tokens: usage.output_tokens ?? null, ok });
  }
}
