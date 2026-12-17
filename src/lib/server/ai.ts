import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { db } from "./db";

const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
let client: Anthropic | null = null;
export const aiEnabled = () => !!process.env.ANTHROPIC_API_KEY;

/** Calls Claude with a forced tool so the reply is structured JSON matching `schema`. */
export async function aiJson<T>(opts: {
  route: string; circleId?: string | null; system: string; prompt: string;
  schema: Record<string, unknown>; maxTokens?: number; timeoutMs?: number; effort?: "low" | "medium" | "high";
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
      output_config: { effort: opts.effort ?? "low", format: { type: "json_schema", schema: strict(opts.schema) } },
      messages: [{ role: "user", content: opts.prompt }],
    }, { timeout: opts.timeoutMs ?? 60_000, maxRetries: 1 });
    usage = res.usage;
    if (res.stop_reason === "max_tokens") throw new Error("Ran out of tokens");
    const block = res.content.find((b) => b.type === "text");
    if (!block || block.type !== "text") throw new Error("No structured output");
    const out = JSON.parse(block.text) as T;
    ok = true;
    return out;
  } finally {
    await db().from("ai_usage").insert({ circle_id: opts.circleId ?? null, route: opts.route, input_tokens: usage.input_tokens ?? null, output_tokens: usage.output_tokens ?? null, ok });
  }
}

/** Structured outputs need additionalProperties:false on every object. */
export function strict(schema: Record<string, unknown>): Record<string, unknown> {
  const walk = (n: unknown): unknown => {
    if (Array.isArray(n)) return n.map(walk);
    if (!n || typeof n !== "object") return n;
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(n)) if (k !== "minimum" && k !== "maximum") o[k] = walk(v);
    if (o.type === "object") o.additionalProperties = false;
    return o;
  };
  return walk(schema) as Record<string, unknown>;
}
