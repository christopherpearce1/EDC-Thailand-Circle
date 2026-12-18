import { randomUUID } from "crypto";
import { db, must } from "@/lib/server/db";
import { COLORS, handle, hash, HttpError, memberToken } from "@/lib/server/auth";

// GET: circle name + profiles for the "who's this?" picker.
export const GET = handle(async (req) => {
  const code = new URL(req.url).searchParams.get("code") ?? "";
  const { data } = await db().from("circles").select("id,name").eq("invite_code", code).maybeSingle();
  if (!data) throw new HttpError(404, "Invite not found");
  const rows = must(await db().from("members").select("id,nickname,avatar_color,claim_pin_hash,created_at").eq("circle_id", data.id).order("created_at")) as { id: string; nickname: string; avatar_color: string; claim_pin_hash: string | null }[];
  return Response.json({ name: data.name, members: rows.map((m) => ({ id: m.id, nickname: m.nickname, avatar_color: m.avatar_color, has_pin: !!m.claim_pin_hash })) });
});

// POST { code, member_id, pin? } picks an existing profile; { code, nickname, pin? } makes a new one.
export const POST = handle(async (req) => {
  const { code, nickname, pin, member_id } = await req.json();
  if (pin && !/^\d{4}$/.test(pin)) throw new HttpError(400, "PIN must be 4 digits");
  const { data: circle } = await db().from("circles").select("id").eq("invite_code", code).maybeSingle();
  if (!circle) throw new HttpError(404, "Invite not found");

  const claim = async (m: { id: string; claim_pin_hash: string | null }) => {
    if (m.claim_pin_hash && (!pin || hash(circle.id + pin) !== m.claim_pin_hash)) throw new HttpError(403, "Wrong PIN");
    const token = memberToken(m.id);
    must(await db().from("members").update({ device_token_hash: hash(token), is_admin: true }).eq("id", m.id));
    return Response.json({ token, claimed: true });
  };
  if (member_id) {
    const { data: m } = await db().from("members").select("id,claim_pin_hash").eq("circle_id", circle.id).eq("id", member_id).maybeSingle();
    if (!m) throw new HttpError(404, "Profile not found");
    return claim(m);
  }
  const nick = String(nickname ?? "").trim().slice(0, 24);
  if (!nick) throw new HttpError(400, "Nickname required");
  const { data: existing } = await db().from("members").select("id,claim_pin_hash").eq("circle_id", circle.id).ilike("nickname", nick).maybeSingle();
  if (existing) return claim(existing);
  const id = randomUUID();
  const token = memberToken(id);
  const { count } = await db().from("members").select("id", { count: "exact", head: true }).eq("circle_id", circle.id);
  must(await db().from("members").insert({ id, circle_id: circle.id, nickname: nick, avatar_color: COLORS[(count ?? 0) % COLORS.length], device_token_hash: hash(token), claim_pin_hash: pin ? hash(circle.id + pin) : null, is_admin: true }));
  return Response.json({ token, claimed: false });
});
