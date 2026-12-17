import { db, must } from "@/lib/server/db";
import { handle, hash, HttpError, requireMember } from "@/lib/server/auth";

export const GET = handle(async (req) => {
  const me = await requireMember(req);
  const circle = must(await db().from("circles").select("id,name,invite_code,meetup_spots,lost_protocol_en,lost_protocol_th").eq("id", me.circle_id).single());
  const members = must(await db().from("members").select("id,nickname,avatar_color,is_admin").eq("circle_id", me.circle_id).order("created_at"));
  const { data: pinRow } = await db().from("members").select("claim_pin_hash").eq("id", me.id).single();
  return Response.json({ me: { ...me, has_pin: !!pinRow?.claim_pin_hash }, circle, members });
});

export const PATCH = handle(async (req) => {
  const me = await requireMember(req);
  const body = await req.json();
  const upd: Record<string, unknown> = {};
  if ("phone" in body) upd.phone = body.phone ? String(body.phone).slice(0, 30) : null;
  if ("phone_in_pdf" in body) upd.phone_in_pdf = !!body.phone_in_pdf;
  if ("solo_ok" in body && typeof body.solo_ok === "object") upd.solo_ok = { ...me.solo_ok, ...body.solo_ok };
  if ("pin" in body) {
    if (!/^\d{4}$/.test(body.pin)) throw new HttpError(400, "PIN must be 4 digits");
    upd.claim_pin_hash = hash(me.circle_id + body.pin);
  }
  must(await db().from("members").update(upd).eq("id", me.id));
  return Response.json({ ok: true });
});
