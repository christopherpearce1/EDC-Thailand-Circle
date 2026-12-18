import "server-only";
import { createHash } from "crypto";
import { db, must } from "./db";
import type { Member } from "./auth";
import type { Day } from "../days";
import { aloneStretches, splitPoints, type MemberPlan } from "../friends";
import { closeAlternatives, votesBySet } from "../alts";

export interface PlanVersionRow {
  id: string; day: Day; kind: string; owner_member_id: string | null; version: number; label_en: string; label_th: string;
  items: MemberPlan["items"]; notices: Record<string, unknown>[]; explanation_en: string; explanation_th: string;
  diff_summary_en: string; diff_summary_th: string; score: number; source: string; created_at: string;
}

export async function latestPlans(circleId: string, day: Day): Promise<PlanVersionRow[]> {
  const rows = must(await db().from("plan_versions").select("*").eq("circle_id", circleId).eq("day", day).order("version", { ascending: false }).limit(60)) as PlanVersionRow[];
  const seen = new Map<string, PlanVersionRow>();
  for (const r of rows) { const k = r.kind + (r.owner_member_id ?? ""); if (!seen.has(k)) seen.set(k, r); }
  return [...seen.values()];
}

export async function plansView(me: Member, day: Day) {
  const [allPlans, members, choices, state, lastDl, daySets] = await Promise.all([
    latestPlans(me.circle_id, day),
    db().from("members").select("id,nickname,avatar_color,solo_ok").eq("circle_id", me.circle_id).order("created_at"),
    db().from("plan_choices").select("member_id,plan_kind").eq("day", day),
    db().from("recompute_state").select("dirty_at,running_since").eq("circle_id", me.circle_id).eq("day", day).maybeSingle(),
    db().from("pdf_downloads").select("plan_kind,plan_version,snapshot_hash,downloaded_at").eq("member_id", me.id).eq("day", day).order("downloaded_at", { ascending: false }).limit(1).maybeSingle(),
    db().from("sets").select("id,start_at,end_at").eq("day", day),
  ]);
  // One group plan per day: older genre plans are hidden and everyone follows the group plan.
  const plans = allPlans.filter((p) => p.kind === "combined" && !p.owner_member_id);
  const mem = must(members) as { id: string; nickname: string; avatar_color: string; solo_ok: Record<string, boolean> }[];
  const memberIds = new Set(mem.map((m) => m.id));
  const choiceBy = new Map((must(choices) as { member_id: string; plan_kind: string }[]).filter((c) => memberIds.has(c.member_id)).map((c) => [c.member_id, c.plan_kind]));
  const planFor = (memberId: string) => {
    void memberId;
    return plans[0];
  };
  const memberPlans: MemberPlan[] = mem.map((m) => {
    const p = planFor(m.id);
    return { memberId: m.id, nickname: m.nickname, kind: p?.kind ?? "combined", items: p?.items ?? [], soloOk: !!m.solo_ok?.[day] };
  }).filter((x) => x.items.length);
  const allTimes = plans.flatMap((p) => p.items.flatMap((i) => [i.arrive, i.leave, i.depart, i.start, i.end].filter(Boolean) as string[])).map((x) => Math.round(Date.parse(x) / 60000));
  const open = allTimes.length ? Math.min(...allTimes) : 0, close = allTimes.length ? Math.max(...allTimes) : 0;
  const mine = planFor(me.id);
  const snapshotHash = createHash("sha256").update(JSON.stringify(memberPlans.map((p) => [p.memberId, p.kind, plans.find((x) => x.kind === p.kind)?.version]).concat([[mine?.kind, mine?.version]]))).digest("hex").slice(0, 16);
  const dl = lastDl.data;
  const ids = mem.map((m) => m.id);
  const prefRows = ids.length ? ((await db().from("prefs").select("set_id,member_id").eq("day", day).in("member_id", ids)).data ?? []) as { set_id: string; member_id: string }[] : [];
  const votes = votesBySet(prefRows);
  const alts = mine ? closeAlternatives(mine.items as { type: string; set_id?: string; arrive?: string; leave?: string }[], (daySets.data ?? []) as { id: string; start_at: string; end_at: string }[], votes) : {};
  const stale = !!dl && dl.snapshot_hash !== snapshotHash;
  return {
    day, plans: plans.filter((p) => !p.owner_member_id || p.owner_member_id === me.id),
    members: mem.map((m) => ({ id: m.id, nickname: m.nickname, avatar_color: m.avatar_color, choice: choiceBy.get(m.id) ?? null, solo_ok: !!m.solo_ok?.[day] })),
    myChoice: choiceBy.get(me.id) ?? null, myPlan: mine ?? null,
    updating: !!(state.data?.dirty_at || state.data?.running_since),
    alone: aloneStretches(memberPlans, open, close),
    splits: splitPoints(memberPlans, open, close),
    memberPlans, open, close,
    lastDownload: dl, stale, snapshotHash, votes, alts,
  };
}
