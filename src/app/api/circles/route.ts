import { db, must } from "@/lib/server/db";
import { COLORS, handle, hash, HttpError, newInviteCode, newToken } from "@/lib/server/auth";

export const POST = handle(async (req) => {
  const { name, nickname, pin } = await req.json();
  if (!name?.trim() || !nickname?.trim()) throw new HttpError(400, "Name and nickname required");
  if (pin && !/^\d{4}$/.test(pin)) throw new HttpError(400, "PIN must be 4 digits");
  const circle = must(await db().from("circles").insert({ name: String(name).trim().slice(0, 60), invite_code: newInviteCode() }).select("id,invite_code").single()) as { id: string; invite_code: string };
  const token = newToken();
  must(await db().from("members").insert({ circle_id: circle.id, nickname: String(nickname).trim().slice(0, 24), avatar_color: COLORS[0], device_token_hash: hash(token), claim_pin_hash: pin ? hash(circle.id + pin) : null, is_admin: true }));
  return Response.json({ token, invite_code: circle.invite_code });
});
