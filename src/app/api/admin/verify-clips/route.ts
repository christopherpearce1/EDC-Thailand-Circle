import { db, must } from "@/lib/server/db";
import { handle, requireAdmin } from "@/lib/server/auth";
import { verifyAct } from "@/lib/server/verifyClips";

export const maxDuration = 300;

// Admin: AI-verify clips for a slice of lineup acts. ?from=0&count=10 (alphabetical), or ?name=...
export const GET = handle(async (req) => {
  await requireAdmin(req);
  const u = new URL(req.url);
  const sets = must(await db().from("sets").select("artist")) as { artist: string }[];
  const all = [...new Set(sets.map((s) => s.artist))].sort();
  const from = Number(u.searchParams.get("from") ?? 0), count = Number(u.searchParams.get("count") ?? 10);
  const names = u.searchParams.get("name") ? [u.searchParams.get("name")!] : all.slice(from, from + count);
  const tagRows = must(await db().from("artists").select("name,genre_tags").in("name", names)) as { name: string; genre_tags: string[] }[];
  const tags = new Map(tagRows.map((r) => [r.name, r.genre_tags ?? []]));
  const results: Record<string, unknown>[] = [];
  const queue = [...names];
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let n = queue.shift(); n; n = queue.shift()) {
      try {
        const v = await verifyAct(n, tags.get(n) ?? []);
        await db().from("artists").upsert({ name: n, ...v.row, preview_override: false, updated_at: new Date().toISOString() }, { onConflict: "name" });
        results.push({ name: n, track: v.row.preview_track, confidence: v.confidence, reason: v.reason });
      } catch (e) { results.push({ name: n, error: String(e) }); }
    }
  }));
  return Response.json({ total: all.length, from, count: names.length, results: results.sort((a, b) => String(a.name).localeCompare(String(b.name))) });
});
