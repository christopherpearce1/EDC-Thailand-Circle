import "server-only";
import { createHash, createHmac, randomBytes } from "crypto";
import { db } from "./db";

export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export const newToken = () => randomBytes(24).toString("base64url");
/** One stable token per profile, so the same profile can be picked on several devices without logging the others out. */
export const memberToken = (memberId: string) => createHmac("sha256", `edc-profile:${process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_KEY ?? ""}`).update(memberId).digest("base64url").slice(0, 32);
export const newInviteCode = () => randomBytes(5).toString("base64url").replace(/[-_]/g, "x").toLowerCase();

export interface Member {
  id: string; circle_id: string; nickname: string; avatar_color: string; is_admin: boolean;
  phone: string | null; phone_in_pdf: boolean; solo_ok: Record<string, boolean>;
}

export class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }

export async function requireMember(req: Request): Promise<Member> {
  const tok = req.headers.get("x-device-token") || new URL(req.url).searchParams.get("t");
  if (!tok) throw new HttpError(401, "Not joined");
  const { data } = await db().from("members").select("id,circle_id,nickname,avatar_color,is_admin,phone,phone_in_pdf,solo_ok").eq("device_token_hash", hash(tok)).maybeSingle();
  if (!data) throw new HttpError(401, "Unknown device");
  return data as Member;
}

export async function requireAdmin(req: Request): Promise<Member> {
  const m = await requireMember(req);
  if (!m.is_admin) throw new HttpError(403, "Admins only");
  return m;
}

export function handle(fn: (req: Request) => Promise<Response>) {
  return async (req: Request) => {
    try { return await fn(req); }
    catch (e) {
      if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
      console.error(e);
      return Response.json({ error: (e as Error).message || "Server error" }, { status: 500 });
    }
  };
}

export const COLORS = ["#7B2CFF", "#FFE500", "#FF3D7F", "#00E0FF", "#39FF88", "#FF8A00", "#C77DFF", "#FF5252", "#4DD0E1", "#AEEA00", "#F06292", "#FFD54F"];
