import "server-only";
import { aiJson } from "./ai";
import { searchNames } from "./clips";

// Gathers Deezer + iTunes candidates for a lineup act and has Claude confirm which one (if any)
// is really the electronic act playing EDC Thailand 2026. Wrong clip is worse than no clip.

const norm = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/ø/gi, "o").toLowerCase().replace(/[^a-z0-9ก-๙]/g, "");
let last = 0;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function get(u: string): Promise<any> {
  for (let i = 0; i < 4; i++) {
    const wait = last + 200 - Date.now(); last = Math.max(Date.now(), last + 200); if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    try { const r = await fetch(u, { signal: AbortSignal.timeout(10000) }); const j = await r.json(); if (j?.error) { await new Promise((r) => setTimeout(r, 2500)); continue; } return j; } catch { await new Promise((r) => setTimeout(r, 1000)); }
  }
  return null;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
async function candidates(q: string) {
  const out: Record<string, unknown>[] = [];
  const found: any[] = (await get(`https://api.deezer.com/search/artist?q=${encodeURIComponent(q)}&limit=15`))?.data ?? [];
  const close = found.filter((a) => norm(a.name) === norm(q) || norm(a.name).replace(/^dj/, "") === norm(q)).slice(0, 4);
  for (const a of close) {
    const top: any[] = ((await get(`https://api.deezer.com/artist/${a.id}/top?limit=15`))?.data ?? []).filter((t: any) => t.preview);
    const own = top.filter((t) => t.artist?.id === a.id);
    const albumIds = [...new Set(own.slice(0, 5).map((t) => t.album?.id))].slice(0, 3);
    const albums = [];
    for (const id of albumIds) { const al = await get(`https://api.deezer.com/album/${id}`); if (al) albums.push({ title: al.title, label: al.label, genres: (al.genres?.data ?? []).map((g: any) => g.name), year: al.release_date?.slice(0, 4) }); }
    out.push({ source: "deezer", artist: a.name, fans: a.nb_fan, albums, tracks: own.slice(0, 10).map((t) => ({ id: t.id, title: t.title, album: t.album?.title })) });
  }
  const it: any[] = (await get(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&attribute=artistTerm&limit=25`))?.results ?? [];
  const itOwn = it.filter((t) => t.previewUrl && norm(t.artistName) === norm(q));
  if (itOwn.length) out.push({ source: "itunes", artist: itOwn[0].artistName, tracks: itOwn.slice(0, 10).map((t) => ({ id: t.trackId, title: t.trackName, album: t.collectionName, genre: t.primaryGenreName, year: t.releaseDate?.slice(0, 4) })) });
  return out;
}

const SYSTEM = `You verify music preview clips for acts on the EDC Thailand 2026 lineup (an electronic dance music festival in Phuket). For each act you get catalogue candidates from Deezer and iTunes that share the act's name. Many names collide with unrelated musicians (Latin/reggaeton, country, K-pop, rock, Thai pop, rap). Pick a candidate ONLY if you are confident it is the same electronic DJ/producer who plays this festival (techno, house, tech house, trance, dubstep, drum & bass, hardstyle, bass, melodic, Thai EDM scene). Check track titles, labels, genres and years against what you know about the act. For a B2B or group act, a track by any listed member is fine. Choose a representative original track by the act itself: avoid slowed/sped-up edits, long mixes, intros, radio-show episodes, and remixes of other artists' songs when an original exists. If unsure, answer source "none" with track_id 0. A wrong clip is much worse than no clip.`;
const SCHEMA = { type: "object", required: ["source", "track_id", "confidence", "reason"], properties: {
  source: { type: "string", enum: ["deezer", "itunes", "none"] }, track_id: { type: "integer" }, confidence: { type: "string", enum: ["high", "medium", "low"] }, reason: { type: "string" } } };

export interface VerifiedRow { preview_url: string | null; preview_track: string | null; preview_source: string; cover_url: string | null }
export async function verifyAct(name: string, tags: string[]): Promise<{ row: VerifiedRow; confidence: string; reason: string }> {
  const cands: Record<string, unknown>[] = [];
  for (const q of searchNames(name).length ? searchNames(name) : [name]) for (const c of await candidates(q)) cands.push({ searched: q, ...c });
  const none: VerifiedRow = { preview_url: null, preview_track: null, preview_source: "none:v", cover_url: null };
  if (!cands.length) return { row: none, confidence: "high", reason: "No catalogue entries with this name" };
  const pick = await aiJson<{ source: string; track_id: number; confidence: string; reason: string }>({
    route: "verify_clip", system: SYSTEM, schema: SCHEMA, maxTokens: 2000, timeoutMs: 60_000,
    prompt: `Act: ${name}\nPerformers in this act (any of them is fine): ${searchNames(name).join(", ")}\nOur genre tags: ${tags.join(", ")}\nCandidates:\n${JSON.stringify(cands)}`,
  });
  if (pick.source === "none" || pick.confidence === "low") return { row: none, confidence: pick.confidence, reason: pick.reason };
  if (pick.source === "deezer") {
    const tr = await get(`https://api.deezer.com/track/${pick.track_id}`);
    if (tr?.preview) return { row: { preview_url: tr.preview, preview_track: `${tr.title} — ${tr.artist?.name}`, preview_source: `deezer:${tr.id}:v`, cover_url: tr.artist?.picture_medium ?? tr.album?.cover_medium ?? null }, confidence: pick.confidence, reason: pick.reason };
  } else {
    const tr = (await get(`https://itunes.apple.com/lookup?id=${pick.track_id}`))?.results?.[0];
    if (tr?.previewUrl) return { row: { preview_url: tr.previewUrl, preview_track: `${tr.trackName} — ${tr.artistName}`, preview_source: `itunes:${tr.trackId}:v`, cover_url: tr.artworkUrl100 ?? null }, confidence: pick.confidence, reason: pick.reason };
  }
  return { row: none, confidence: "low", reason: "Picked track had no preview" };
}
