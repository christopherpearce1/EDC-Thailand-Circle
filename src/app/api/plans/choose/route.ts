import { db, must } from "@/lib/server/db";
import { handle, HttpError, requireMember } from "@/lib/server/auth";
import { isDay } from "@/lib/days";

export const POST = handle(async (req) => {
  const me = await requireMember(req);
  const { day, kind } = await req.json();
  if (!isDay(day) || !["combined", "cluster_a", "cluster_b", "personal"].includes(kind)) throw new HttpError(400, "Bad input");
  must(await db().from("plan_choices").upsert({ member_id: me.id, day, plan_kind: kind, updated_at: new Date().toISOString() }));
  return Response.json({ ok: true });
});
