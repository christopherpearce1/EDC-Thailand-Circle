// AI-tags every untagged artist in batches of 20. Usage: node --env-file=.env.local scripts/tag-artists.mjs
import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const ai = new Anthropic();
const GENRES = ["House","Tech House","Techno","Melodic Techno","Trance","Big Room","Progressive","Dubstep","Riddim","Bass House","Drum & Bass","Hardstyle","Hard Techno","Trap","Future Bass","Afro House","Pop/Dance","Other"];
const { data: rows, error } = await sb.from("artists").select("name").is("confidence", null);
if (error) throw error;
const names = rows.map((r) => r.name);
console.log(`${names.length} artists to tag`);
for (let i = 0; i < names.length; i += 20) {
  const batch = names.slice(i, i + 20);
  const res = await ai.messages.create({
    model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5", max_tokens: 6000,
    system: "You tag DJs/acts on the EDC Thailand 2026 lineup (Phuket). Some are Thai local DJs. If unsure who an act is, give your best guess with low confidence (<0.5). Vibe blurbs: one punchy line, no hype clichés. Thai blurb must be natural Thai; never translate artist names.",
    tools: [{ name: "answer", description: "Tags per artist", input_schema: { type: "object", properties: { artists: { type: "array", items: { type: "object", properties: {
      name: { type: "string" }, genre_tags: { type: "array", items: { type: "string", enum: GENRES } }, subgenre: { type: "string" },
      energy: { type: "integer", minimum: 1, maximum: 5 }, bpm_range: { type: "string", description: "e.g. 124-128" },
      vibe_blurb_en: { type: "string" }, vibe_blurb_th: { type: "string" }, confidence: { type: "number" } },
      required: ["name", "genre_tags", "subgenre", "energy", "bpm_range", "vibe_blurb_en", "vibe_blurb_th", "confidence"] } } }, required: ["artists"] } }],
    tool_choice: { type: "tool", name: "answer" },
    messages: [{ role: "user", content: `Tag these acts (use the exact names given):\n${batch.join("\n")}` }],
  });
  const out = res.content.find((b) => b.type === "tool_use").input.artists;
  for (const a of out) {
    if (!batch.includes(a.name)) { console.warn("unexpected name", a.name); continue; }
    const r = await sb.from("artists").update({ ...a, updated_at: new Date().toISOString() }).eq("name", a.name);
    if (r.error) console.error(a.name, r.error.message);
  }
  await sb.from("ai_usage").insert({ route: "tag_artists", input_tokens: res.usage.input_tokens, output_tokens: res.usage.output_tokens, ok: true });
  console.log(`tagged ${Math.min(i + 20, names.length)}/${names.length}`);
}
