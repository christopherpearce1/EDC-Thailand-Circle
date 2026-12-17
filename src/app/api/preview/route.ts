import { db } from "@/lib/server/db";
import { handle, HttpError, requireMember } from "@/lib/server/auth";

async function deezer(name: string) {
  const r = await fetch(`https://api.deezer.com/search?q=${encodeURIComponent(`artist:"${name}"`)}&limit=10`, { signal: AbortSignal.timeout(6000) });
  if (!r.ok) return null;
  const j = await r.json();
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9ก-๙]/g, "");
  const hit = (j.data ?? []).find((t: { preview?: string; artist?: { name?: string } }) => t.preview && norm(t.artist?.name ?? "") === norm(name)) ?? (j.data ?? []).find((t: { preview?: string }) => t.preview);
  return hit ? { preview_url: hit.preview, preview_track: `${hit.title} — ${hit.artist?.name}`, preview_source: "deezer", cover_url: hit.artist?.picture_medium ?? hit.album?.cover_medium ?? null } : null;
}
async function itunes(name: string) {
  const r = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(name)}&entity=song&limit=5`, { signal: AbortSignal.timeout(6000) });
  if (!r.ok) return null;
  const hit = ((await r.json()).results ?? []).find((t: { previewUrl?: string }) => t.previewUrl);
  return hit ? { preview_url: hit.previewUrl, preview_track: `${hit.trackName} — ${hit.artistName}`, preview_source: "itunes", cover_url: hit.artworkUrl100 ?? null } : null;
}

export const GET = handle(async (req) => {
  await requireMember(req);
  const name = new URL(req.url).searchParams.get("artist") ?? "";
  if (!name) throw new HttpError(400, "artist required");
  const { data: row } = await db().from("artists").select("preview_url,preview_track,cover_url,preview_override,updated_at").eq("name", name).maybeSingle();
  // Deezer preview URLs are signed and expire; refresh after 12h unless admin pinned it.
  const exp = Number(row?.preview_url?.match(/exp=(\d+)/)?.[1] ?? 0) * 1000; // Deezer links expire after ~15 min
  const fresh = row?.preview_url && (exp ? exp - Date.now() > 60_000 : Date.now() - Date.parse(row.updated_at) < 12 * 3600_000);
  if (row?.preview_url && (row.preview_override || fresh)) return Response.json(row);
  const found = (await deezer(name).catch(() => null)) ?? (await itunes(name).catch(() => null));
  if (found) await db().from("artists").upsert({ name, ...found, updated_at: new Date().toISOString() }, { onConflict: "name" });
  return Response.json(found ?? { preview_url: null });
});
