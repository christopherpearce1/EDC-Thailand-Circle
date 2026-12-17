import { db } from "@/lib/server/db";
import { handle, HttpError, requireMember } from "@/lib/server/auth";

/** Idempotent upsert of a ♥/⭐. level: "like" | "must_see" | null. */
export const POST = handle(async (req) => {
  const me = await requireMember(req);
  const { setId, level } = await req.json();
  if (![null, "like", "must_see"].includes(level)) throw new HttpError(400, "Bad level");
  const { data, error } = await db().rpc("set_pref", { p_member: me.id, p_set: setId, p_level: level });
  if (error) throw new HttpError(400, error.message);
  return Response.json({ ok: true, replaced: data?.[0]?.replaced_set ?? null });
});
