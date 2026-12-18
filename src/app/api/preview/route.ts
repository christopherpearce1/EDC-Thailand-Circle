import { db } from "@/lib/server/db";
import { handle, HttpError, requireMember } from "@/lib/server/auth";
import { findClip, refreshDeezer } from "@/lib/server/clips";

interface Row { name?: string; preview_url: string | null; preview_track: string | null; preview_source: string | null; cover_url: string | null; preview_override: boolean; updated_at: string; genre_tags?: string[]; energy?: number | null }
type Clip = { preview_url: string | null; preview_track?: string | null; cover_url?: string | null };

/** The act's own clip: cached, refreshed when the Deezer link expired, searched only if never verified. */
async function ownClip(name: string): Promise<Clip> {
  const { data: row } = await db().from("artists").select("preview_url,preview_track,preview_source,cover_url,preview_override,updated_at").eq("name", name).maybeSingle<Row>();
  // Deezer preview links are signed and expire after ~15 min; other sources keep for 12h unless verified/pinned.
  const exp = Number(row?.preview_url?.match(/exp=(\d+)/)?.[1] ?? 0) * 1000;
  const fresh = row?.preview_url && (exp ? exp - Date.now() > 60_000 : Date.now() - Date.parse(row.updated_at) < 12 * 3600_000);
  if (row?.preview_url && (row.preview_override || fresh)) return row;
  const verified = row?.preview_source?.endsWith(":v");
  if (verified && !row?.preview_source?.startsWith("deezer:")) return row?.preview_url ? row : { preview_url: null }; // verified iTunes clip, or verified "no clip"
  const recent = row && Date.now() - Date.parse(row.updated_at) < 12 * 3600_000;
  if (recent && row.preview_source === "none") return { preview_url: null };
  const now = new Date().toISOString();
  const refreshed = await refreshDeezer(row?.preview_source ?? null);
  if (refreshed && row) {
    await db().from("artists").update({ preview_url: refreshed, updated_at: now }).eq("name", name);
    return { ...row, preview_url: refreshed };
  }
  if (verified) return row!; // never fall back to an unverified search for a verified act
  const found = await findClip(name);
  await db().from("artists").upsert({ name, ...(found ?? { preview_url: null, preview_track: null, preview_source: "none" }), updated_at: now }, { onConflict: "name" });
  return found ?? { preview_url: null };
}

/** For acts with no clip of their own: a verified clip from the lineup act with the closest sound. */
async function similarAct(name: string): Promise<string | null> {
  const { data: rows } = await db().from("artists").select("name,genre_tags,energy,preview_source");
  const all = (rows ?? []) as { name: string; genre_tags: string[] | null; energy: number | null; preview_source: string | null }[];
  const me = all.find((r) => r.name === name);
  const { data: sets } = await db().from("sets").select("artist");
  const onLineup = new Set((sets ?? []).map((s: { artist: string }) => s.artist));
  const tags = new Set(me?.genre_tags ?? []);
  const pool = all.filter((r) => r.name !== name && onLineup.has(r.name) && r.preview_source?.endsWith(":v") && !r.preview_source.startsWith("none"));
  if (!pool.length) return null;
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const score = (r: (typeof pool)[number]) => (r.genre_tags ?? []).filter((t) => tags.has(t)).length * 10 - Math.abs((r.energy ?? 3) - (me?.energy ?? 3)) * 3;
  const best = Math.max(...pool.map(score));
  const top = pool.filter((r) => score(r) >= best - 3).sort((a, b) => a.name.localeCompare(b.name));
  return top[h % top.length].name; // stable per act, varied across acts
}

export const GET = handle(async (req) => {
  await requireMember(req);
  const name = new URL(req.url).searchParams.get("artist") ?? "";
  if (!name) throw new HttpError(400, "artist required");
  const own = await ownClip(name);
  if (own.preview_url) return Response.json(own);
  const alt = await similarAct(name).catch(() => null);
  if (alt) {
    const c = await ownClip(alt).catch(() => ({ preview_url: null }) as Clip);
    if (c.preview_url) return Response.json({ preview_url: c.preview_url, preview_track: c.preview_track ?? null, cover_url: null, similar_to: alt });
  }
  return Response.json({ preview_url: null });
});
