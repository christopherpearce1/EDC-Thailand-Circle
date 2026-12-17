import { db, must } from "@/lib/server/db";
import { handle, requireAdmin } from "@/lib/server/auth";
import { findClip } from "@/lib/server/clips";

export const maxDuration = 300;

// Admin: re-match every lineup artist to a clip and report what was picked (?redo=1 ignores the cache).
export const GET = handle(async (req) => {
  await requireAdmin(req);
  const redo = new URL(req.url).searchParams.get("redo") === "1";
  const sets = must(await db().from("sets").select("artist")) as { artist: string }[];
  const names = [...new Set(sets.map((s) => s.artist))].sort();
  const rows = must(await db().from("artists").select("name,preview_track,preview_source,preview_override").in("name", names)) as { name: string; preview_track: string | null; preview_source: string | null; preview_override: boolean }[];
  const by = new Map(rows.map((r) => [r.name, r]));
  const out: Record<string, string | null> = {};
  const queue = [...names];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let n = queue.shift(); n; n = queue.shift()) {
      const r = by.get(n);
      if (r?.preview_override || (!redo && r?.preview_source)) { out[n] = r?.preview_source === "none" ? null : r?.preview_track ?? null; continue; }
      const c = await findClip(n).catch(() => null);
      await db().from("artists").upsert({ name: n, ...(c ?? { preview_url: null, preview_track: null, preview_source: "none" }), updated_at: new Date().toISOString() }, { onConflict: "name" });
      out[n] = c?.preview_track ?? null;
    }
  }));
  const missing = names.filter((n) => !out[n]);
  return Response.json({ matched: names.length - missing.length, total: names.length, missing, picks: out });
});
