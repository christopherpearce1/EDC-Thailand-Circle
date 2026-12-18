import { db, must } from "@/lib/server/db";
import { handle, HttpError, requireMember } from "@/lib/server/auth";
import { plansView } from "@/lib/server/view";
import { renderPlanPdf, type PdfDay } from "@/lib/server/pdf";
import { loadWalk } from "@/lib/server/plans";
import { DAYS, isDay, type Day } from "@/lib/days";
import { isLocale } from "@/i18n/dict";

export const maxDuration = 60;

export const GET = handle(async (req) => {
  const me = await requireMember(req);
  const q = new URL(req.url).searchParams;
  const which = q.get("day") ?? "all";
  const locale = isLocale(q.get("locale")) ? (q.get("locale") as "en" | "th") : "en";
  const theme = q.get("theme") === "light" ? "light" : "dark";
  const days: Day[] = which === "all" ? [...DAYS] : isDay(which) ? [which] : [];
  if (!days.length) throw new HttpError(400, "Bad day");

  const [views, setsRows, stages, walk, circle, pois, phoneRows, prefs] = await Promise.all([
    Promise.all(days.map((d) => plansView(me, d))),
    db().from("sets").select("id,artist,stage_id,start_at,end_at"),
    db().from("stages").select("id,name").order("sort"),
    loadWalk(),
    db().from("circles").select("name,meetup_spots,lost_protocol_en,lost_protocol_th").eq("id", me.circle_id).single(),
    db().from("pois").select("type,label,near_stage_id,note"),
    db().from("members").select("nickname,phone").eq("circle_id", me.circle_id).eq("phone_in_pdf", true).not("phone", "is", null),
    db().from("prefs").select("set_id,level,member_id,members!inner(nickname,circle_id)").eq("level", "must_see").eq("members.circle_id", me.circle_id),
  ]);
  const mustSeeBy: Record<string, string[]> = {};
  for (const p of must(prefs) as unknown as { set_id: string; members: { nickname: string } }[]) (mustSeeBy[p.set_id] ??= []).push(p.members.nickname);
  const pdfDays: PdfDay[] = views.filter((v) => v.myPlan).map((v) => ({ day: v.day, plan: v.myPlan!, memberPlans: v.memberPlans, open: v.open, close: v.close, splits: v.splits, mustSeeBy, votes: v.votes, alts: v.alts }));
  if (!pdfDays.length) throw new HttpError(409, "No plans yet. Open the Plans tab first.");
  const c = must(circle) as { name: string; meetup_spots: Record<string, { place: string; time: string; note?: string }>; lost_protocol_en: string; lost_protocol_th: string };
  const walkMeta = await import("../../../../data/walk_times.json");

  const buf = await renderPlanPdf({
    locale, theme, me: { id: me.id, nickname: me.nickname }, circleName: c.name, days: pdfDays,
    sets: Object.fromEntries((must(setsRows) as { id: string; artist: string; stage_id: string; start_at: string; end_at: string }[]).map((s) => [s.id, s])),
    stages: must(stages) as { id: string; name: string }[], walk, walkEstimated: !!walkMeta.estimated,
    meetups: c.meetup_spots ?? {}, lost: locale === "th" ? c.lost_protocol_th : c.lost_protocol_en,
    pois: must(pois) as { type: string; label: string; near_stage_id: string | null; note: string | null }[],
    phones: must(phoneRows) as { nickname: string; phone: string }[], generatedAt: new Date(),
  });
  await db().from("pdf_downloads").insert(views.filter((v) => v.myPlan).map((v) => ({ member_id: me.id, day: v.day, plan_kind: v.myPlan!.kind, plan_version: v.myPlan!.version, snapshot_hash: v.snapshotHash })));
  const safeNick = me.nickname.replace(/[^\p{L}\p{N}_-]+/gu, "_");
  const fname = `EDC-Circle-${safeNick}-${which.toUpperCase()}.pdf`;
  return new Response(new Uint8Array(buf), {
    headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${fname.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(fname)}`, "cache-control": "no-store" },
  });
});
