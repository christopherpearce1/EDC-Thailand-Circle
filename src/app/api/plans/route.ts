import { after } from "next/server";
import { handle, HttpError, requireMember } from "@/lib/server/auth";
import { ensurePlans, maybeRecompute } from "@/lib/server/plans";
import { plansView } from "@/lib/server/view";
import { isDay } from "@/lib/days";

export const maxDuration = 300;

export const GET = handle(async (req) => {
  const me = await requireMember(req);
  const day = new URL(req.url).searchParams.get("day");
  if (!isDay(day)) throw new HttpError(400, "Bad day");
  const existing = await ensurePlans(me.circle_id, day);
  after(async () => { try { await maybeRecompute(me.circle_id, day, existing === 0); } catch (e) { console.error("recompute", e); } });
  return Response.json(await plansView(me, day));
});
