import { db } from "@/lib/server/db";
import { handle, HttpError, requireMember } from "@/lib/server/auth";
import { findClip, refreshDeezer } from "@/lib/server/clips";

export const GET = handle(async (req) => {
  await requireMember(req);
  const name = new URL(req.url).searchParams.get("artist") ?? "";
  if (!name) throw new HttpError(400, "artist required");
  const { data: row } = await db().from("artists").select("preview_url,preview_track,preview_source,cover_url,preview_override,updated_at").eq("name", name).maybeSingle();
  // Deezer preview URLs are signed and expire; refresh after 12h unless admin pinned it.
  const exp = Number(row?.preview_url?.match(/exp=(\d+)/)?.[1] ?? 0) * 1000; // Deezer links expire after ~15 min
  const fresh = row?.preview_url && (exp ? exp - Date.now() > 60_000 : Date.now() - Date.parse(row.updated_at) < 12 * 3600_000);
  if (row?.preview_url && (row.preview_override || fresh)) return Response.json(row);
  const recent = row && Date.now() - Date.parse(row.updated_at) < 12 * 3600_000;
  if (recent && row.preview_source === "none") return Response.json({ preview_url: null }); // known miss, don't search again yet
  const verified = row?.preview_source?.endsWith(":v");
  if (verified && !row?.preview_source?.startsWith("deezer:")) return Response.json(row?.preview_url ? row : { preview_url: null }); // verified iTunes clip or verified "no clip"
  const now = new Date().toISOString();
  const refreshed = await refreshDeezer(row?.preview_source ?? null);
  if (refreshed && row) {
    await db().from("artists").update({ preview_url: refreshed, updated_at: now }).eq("name", name);
    return Response.json({ ...row, preview_url: refreshed });
  }
  if (verified) return Response.json(row); // verified Deezer track whose link couldn't be refreshed right now: never fall back to a fresh search
  const found = await findClip(name);
  await db().from("artists").upsert({ name, ...(found ?? { preview_url: null, preview_track: null, preview_source: "none" }), updated_at: now }, { onConflict: "name" });
  return Response.json(found ?? { preview_url: null });
});
