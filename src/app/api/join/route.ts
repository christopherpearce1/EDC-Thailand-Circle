import { db, must } from "@/lib/server/db";
import { COLORS, handle, hash, HttpError, newToken } from "@/lib/server/auth";

export const GET = handle(async (req) => {
  const code = new URL(req.url).searchParams.get("code") ?? "";
  const { data } = await db().from("circles").select("id,name").eq("invite_code", code).maybeSingle();
  if (!data) throw new HttpError(404, "Invite not found");
  const members = must(await db().from("members").select("nickname,avatar_color").eq("circle_id", data.id));
  return Response.json({ name: data.name, members });
});

export const POST = handle(async (req) => {
  const { code, nickname, pin } = await req.json();
  const nick = String(nickname ?? "").trim().slice(0, 24);
  if (!nick) throw new HttpError(400, "Nickname required");
  if (pin && !/^\d{4}$/.test(pin)) throw new HttpError(400, "PIN must be 4 digits");
  const { data: circle } = await db().from("circles").select("id").eq("invite_code", code).maybeSingle();
  if (!circle) throw new HttpError(404, "Invite not found");
  const token = newToken();
  const { data: existing } = await db().from("members").select("id,claim_pin_hash").eq("circle_id", circle.id).ilike("nickname", nick).maybeSingle();
  if (existing) {
    if (!existing.claim_pin_hash) throw new HttpError(409, "That name is taken in this circle");
    if (!pin || hash(circle.id + pin) !== existing.claim_pin_hash) throw new HttpError(403, "Wrong PIN");
    must(await db().from("members").update({ device_token_hash: hash(token) }).eq("id", existing.id));
    return Response.json({ token, claimed: true });
  }
  const { count } = await db().from("members").select("id", { count: "exact", head: true }).eq("circle_id", circle.id);
  must(await db().from("members").insert({ circle_id: circle.id, nickname: nick, avatar_color: COLORS[(count ?? 0) % COLORS.length], device_token_hash: hash(token), claim_pin_hash: pin ? hash(circle.id + pin) : null }));
  return Response.json({ token, claimed: false });
});
