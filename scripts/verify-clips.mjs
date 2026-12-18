// Verifies every lineup act's preview clip: gathers Deezer + iTunes candidates, and Claude
// confirms which (if any) is really the electronic act playing EDC Thailand 2026.
// Writes verified picks to artists (preview_source "deezer:<id>:v" / "itunes:<id>:v", or "none:v").
// Usage: node scripts/verify-clips.mjs [--only "Name"] [--dry]
import fs from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";

const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
const dry = args.includes("--dry");
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY);
const ai = new Anthropic();
const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";

const ALIASES = { "Worship": ["Sub Focus", "Dimension", "Culture Shock", "1991"], "Wujackers": ["Wukong", "Bassjackers"], "Leveltronics (Subtronics B2B Level Up)": ["Subtronics", "Level Up"], "Space 92 x Popof: Turbulences": ["Space 92", "Popof"], "Siren (TH)": ["Siren"] };
const searchNames = (name) => ALIASES[name] ?? (() => { const base = name.replace(/\s*\((?:[^)]*set[^)]*)\)\s*$/i, "").trim(); const p = base.split(/\s+(?:B2B|b2b|x|vs\.?)\s+/).filter(Boolean); return [...new Set(p.length > 1 ? p : [base])]; })();
const norm = (s) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/ø/gi, "o").toLowerCase().replace(/[^a-z0-9ก-๙]/g, "");

let last = 0;
async function get(u) {
  for (let i = 0; i < 4; i++) {
    const wait = last + 220 - Date.now(); if (wait > 0) await new Promise((r) => setTimeout(r, wait)); last = Date.now();
    try { const r = await fetch(u, { signal: AbortSignal.timeout(10000) }); const j = await r.json(); if (j?.error) { await new Promise((r) => setTimeout(r, 2500)); continue; } return j; } catch { await new Promise((r) => setTimeout(r, 1500)); }
  }
  return null;
}

async function candidates(q) {
  const out = [];
  const found = (await get(`https://api.deezer.com/search/artist?q=${encodeURIComponent(q)}&limit=15`))?.data ?? [];
  const close = found.filter((a) => norm(a.name) === norm(q) || norm(a.name).replace(/^dj/, "") === norm(q)).slice(0, 4);
  for (const a of close) {
    const top = ((await get(`https://api.deezer.com/artist/${a.id}/top?limit=15`))?.data ?? []).filter((t) => t.preview);
    const own = top.filter((t) => t.artist?.id === a.id);
    const albumIds = [...new Set(own.slice(0, 5).map((t) => t.album?.id))].slice(0, 3);
    const albums = [];
    for (const id of albumIds) { const al = await get(`https://api.deezer.com/album/${id}`); if (al) albums.push({ title: al.title, label: al.label, genres: (al.genres?.data ?? []).map((g) => g.name), year: al.release_date?.slice(0, 4) }); }
    out.push({ source: "deezer", artist: a.name, artist_id: a.id, fans: a.nb_fan, albums, tracks: own.slice(0, 10).map((t) => ({ id: t.id, title: t.title, album: t.album?.title })) });
  }
  const it = (await get(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&attribute=artistTerm&limit=25`))?.results ?? [];
  const itOwn = it.filter((t) => t.previewUrl && norm(t.artistName) === norm(q));
  if (itOwn.length) out.push({ source: "itunes", artist: itOwn[0].artistName, tracks: itOwn.slice(0, 10).map((t) => ({ id: t.trackId, title: t.trackName, album: t.collectionName, genre: t.primaryGenreName, year: t.releaseDate?.slice(0, 4) })) });
  return out;
}

const schema = { type: "object", additionalProperties: false, required: ["source", "track_id", "confidence", "reason"], properties: {
  source: { type: "string", enum: ["deezer", "itunes", "none"] }, track_id: { type: "integer" }, confidence: { type: "string", enum: ["high", "medium", "low"] }, reason: { type: "string" } } };
const system = `You verify music preview clips for acts on the EDC Thailand 2026 lineup (an electronic dance music festival in Phuket). For each act you get catalogue candidates from Deezer and iTunes that share the act's name. Many names collide with unrelated musicians (Latin/reggaeton, country, K-pop, rock, Thai pop, rap). Pick a candidate ONLY if you are confident it is the same electronic DJ/producer who plays this festival (genres like techno, house, tech house, trance, dubstep, drum & bass, hardstyle, bass, melodic, Thai EDM scene). Check the track titles, labels (e.g. Insomniac, Spinnin', Drumcode, UKF, Monstercat, Armada), genres and years against what you know about the act. For a B2B or group act, a track by any listed member is fine. Choose a representative original track by the act itself: avoid slowed/sped-up edits, mixes longer than a normal track, intros, radio-show episodes, and remixes of other artists' songs when an original exists. If unsure, answer source "none" with track_id 0. Being wrong is much worse than having no clip.`;

const { data: sets } = await sb.from("sets").select("artist");
const { data: tagRows } = await sb.from("artists").select("name,genre_tags,subgenre");
const tags = new Map(tagRows.map((r) => [r.name, r]));
const names = [...new Set(sets.map((s) => s.artist))].sort().filter((n) => !only || n === only);
const results = [];
let idx = 0;
async function worker() {
  for (let n = names[idx++]; n; n = names[idx++]) {
    const cands = [];
    for (const q of searchNames(n)) for (const c of await candidates(q)) cands.push({ searched: q, ...c });
    let pick = { source: "none", track_id: 0, confidence: "high", reason: "no candidates with this name" };
    if (cands.length) {
      const t = tags.get(n);
      const res = await ai.messages.create({ model: MODEL, max_tokens: 2000, system, output_config: { effort: "low", format: { type: "json_schema", schema } },
        messages: [{ role: "user", content: `Act: ${n}\nOur genre tags: ${(t?.genre_tags ?? []).join(", ")}${t?.subgenre ? ` (${t.subgenre})` : ""}\nCandidates:\n${JSON.stringify(cands)}` }] });
      pick = JSON.parse(res.content.find((b) => b.type === "text").text);
    }
    let row = { preview_url: null, preview_track: null, preview_source: "none:v", cover_url: null };
    if (pick.source !== "none" && pick.confidence !== "low") {
      if (pick.source === "deezer") {
        const tr = await get(`https://api.deezer.com/track/${pick.track_id}`);
        if (tr?.preview) row = { preview_url: tr.preview, preview_track: `${tr.title} — ${tr.artist?.name}`, preview_source: `deezer:${tr.id}:v`, cover_url: tr.artist?.picture_medium ?? tr.album?.cover_medium ?? null };
      } else {
        const tr = (await get(`https://itunes.apple.com/lookup?id=${pick.track_id}`))?.results?.[0];
        if (tr?.previewUrl) row = { preview_url: tr.previewUrl, preview_track: `${tr.trackName} — ${tr.artistName}`, preview_source: `itunes:${tr.trackId}:v`, cover_url: tr.artworkUrl100 ?? null };
      }
    }
    results.push({ name: n, track: row.preview_track, src: row.preview_source, confidence: pick.confidence, reason: pick.reason });
    console.log(`${n} => ${row.preview_track ?? "(none)"} [${pick.confidence}] ${pick.reason}`);
    if (!dry) { const r = await sb.from("artists").upsert({ name: n, ...row, preview_override: false, updated_at: new Date().toISOString() }, { onConflict: "name" }); if (r.error) console.error(n, r.error.message); }
  }
}
await Promise.all([worker(), worker(), worker()]);
fs.writeFileSync("data/clip-audit.json", JSON.stringify(results.sort((a, b) => a.name.localeCompare(b.name)), null, 1) + "\n");
console.log(`Verified ${results.filter((r) => r.track).length} of ${results.length}`);
