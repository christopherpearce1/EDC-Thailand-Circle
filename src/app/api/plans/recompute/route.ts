import { db } from "@/lib/server/db";
import { handle, HttpError, requireAdmin } from "@/lib/server/auth";
import { maybeRecompute } from "@/lib/server/plans";
import { isDay } from "@/lib/days";

export const maxDuration = 300;

export const POST = handle(async (req) => {
  const me = await requireAdmin(req);
  const { day } = await req.json();
  if (!isDay(day)) throw new HttpError(400, "Bad day");
  await db().rpc("mark_dirty", { p_circle: me.circle_id, p_day: day });
  const ran = await maybeRecompute(me.circle_id, day, true, true);
  return Response.json({ ok: true, ran });
});
