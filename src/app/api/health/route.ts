import { db } from "@/lib/server/db";

/** Config check that never reveals secrets: which kind of key is set, and whether the DB answers. */
export async function GET() {
  const e = process.env;
  const key = (e.SUPABASE_SERVICE_ROLE_KEY || e.SUPABASE_SERVICE_KEY || e.SUPABASE_SECRET_KEY || "").trim();
  let keyKind = "missing";
  if (key.startsWith("sb_secret_")) keyKind = "secret (ok)";
  else if (key.startsWith("sb_publishable_")) keyKind = "publishable (WRONG: use the service role key)";
  else if (key.startsWith("eyJ")) {
    try { const role = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString()).role; keyKind = role === "service_role" ? "service_role (ok)" : `${role} (WRONG: use the service role key)`; } catch { keyKind = "unreadable JWT"; }
  } else if (key) keyKind = "unknown format";
  let db_ok = false, sets = 0, err: string | null = null;
  try { const r = await db().from("sets").select("id", { count: "exact", head: true }); db_ok = !r.error; sets = r.count ?? 0; err = r.error?.message ?? null; } catch (x) { err = (x as Error).message; }
  return Response.json({
    supabase_url: (e.NEXT_PUBLIC_SUPABASE_URL || e.SUPABASE_URL || "").replace(/^https:\/\/([a-z0-9]{4})[a-z0-9]+/, "https://$1…") || "missing",
    service_key: keyKind, anthropic_key: e.ANTHROPIC_API_KEY ? "set" : "missing", model: e.ANTHROPIC_MODEL || "(default)",
    db_ok, sets_visible: sets, error: err,
  });
}
