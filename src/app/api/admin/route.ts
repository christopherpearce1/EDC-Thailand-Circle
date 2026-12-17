import { db, must } from "@/lib/server/db";
import { handle, HttpError, newInviteCode, requireAdmin } from "@/lib/server/auth";
import { DAYS } from "@/lib/days";

export const GET = handle(async (req) => {
  const me = await requireAdmin(req);
  const [walk, usage, members, history] = await Promise.all([
    db().from("walk_times").select("*"),
    db().from("ai_usage").select("route,input_tokens,output_tokens,ok,at").or(`circle_id.eq.${me.circle_id},circle_id.is.null`).order("at", { ascending: false }).limit(200),
    db().from("members").select("id,nickname,is_admin").eq("circle_id", me.circle_id),
    db().from("prefs_history").select("member_id,set_id,level,at").order("at", { ascending: false }).limit(300),
  ]);
  const ids = new Set(must(members).map((m: { id: string }) => m.id));
  return Response.json({ walk: must(walk), usage: must(usage), members: must(members), history: (must(history) as { member_id: string }[]).filter((h) => ids.has(h.member_id)).slice(0, 100) });
});

async function markAllDirty(circleIds: string[], days: readonly string[]) {
  for (const c of circleIds) for (const d of days) await db().rpc("mark_dirty", { p_circle: c, p_day: d });
}

export const POST = handle(async (req) => {
  const me = await requireAdmin(req);
  const b = await req.json();
  const allCircles = async () => (must(await db().from("circles").select("id")) as { id: string }[]).map((c) => c.id);
  switch (b.action) {
    case "edit_set": {
      const upd: Record<string, unknown> = { updated_at: new Date().toISOString() };
      for (const k of ["artist", "stage_id", "start_at", "end_at"]) if (b[k]) upd[k] = b[k];
      if (b.artist) { upd.members = String(b.artist).split(/\s+(?:B2B|vs\.?)\s+/i); await db().from("artists").upsert({ name: b.artist }, { onConflict: "name", ignoreDuplicates: true }); }
      const set = must(await db().from("sets").update(upd).eq("id", b.id).select("day").single()) as { day: string };
      await markAllDirty(await allCircles(), [set.day]);
      break;
    }
    case "walk": {
      const m = Math.max(1, Math.round(Number(b.minutes)));
      must(await db().from("walk_times").upsert([{ from_stage: b.from, to_stage: b.to, minutes: m }, { from_stage: b.to, to_stage: b.from, minutes: m }]));
      await markAllDirty(await allCircles(), DAYS);
      break;
    }
    case "meetup": {
      const c = must(await db().from("circles").select("meetup_spots").eq("id", me.circle_id).single()) as { meetup_spots: Record<string, unknown> };
      must(await db().from("circles").update({ meetup_spots: { ...c.meetup_spots, [b.day]: { place: b.place, time: b.time, note: b.note ?? "" } } }).eq("id", me.circle_id));
      break;
    }
    case "lost_protocol":
      must(await db().from("circles").update({ lost_protocol_en: b.en, lost_protocol_th: b.th }).eq("id", me.circle_id));
      break;
    case "promote":
      must(await db().from("members").update({ is_admin: !!b.is_admin }).eq("id", b.member_id).eq("circle_id", me.circle_id));
      break;
    case "remove":
      if (b.member_id === me.id) throw new HttpError(400, "Can't remove yourself");
      must(await db().from("members").delete().eq("id", b.member_id).eq("circle_id", me.circle_id));
      await markAllDirty([me.circle_id], DAYS);
      break;
    case "regen_invite":
      must(await db().from("circles").update({ invite_code: newInviteCode() }).eq("id", me.circle_id));
      break;
    case "preview_override":
      must(await db().from("artists").update({ preview_url: b.preview_url, preview_track: b.preview_track ?? null, preview_source: "admin", preview_override: true }).eq("name", b.name));
      break;
    default: throw new HttpError(400, "Unknown action");
  }
  return Response.json({ ok: true });
});
