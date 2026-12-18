import "server-only";
import { createHash } from "crypto";
import { db, must } from "./db";
import { aiEnabled, aiJson } from "./ai";
import { artistVector, twoMeans, type ArtistTags } from "../cluster";
import { dayBase, hhmm, PLAN_KINDS, type Day, type PlanKind } from "../days";
import {
  PLANNER, deriveNotices, findBreakWindow, itemStart, scorePlan, solve, toIso, toMin, validatePlan,
  type Min, type PlanItem, type Problem, type PSet, type WalkMatrix,
} from "../planner";

export interface SetRow { id: string; day: Day; stage_id: string; artist: string; members: string[]; start_at: string; end_at: string }
export interface PrefRow { member_id: string; set_id: string; day: Day; level: "like" | "must_see" }
export interface MemberRow { id: string; nickname: string }

/** Plan items as stored and sent to clients (ISO times). */
export type StoredItem =
  | { type: "set"; set_id: string; stage_id: string; arrive: string; leave: string }
  | { type: "walk"; from: string; to: string; depart: string; arrive: string }
  | { type: "break"; start: string; end: string; reason?: string };

export const toStored = (items: PlanItem[]): StoredItem[] => items.map((i) =>
  i.type === "set" ? { type: "set", set_id: i.setId, stage_id: i.stageId, arrive: toIso(i.arrive), leave: toIso(i.leave) }
  : i.type === "walk" ? { type: "walk", from: i.from, to: i.to, depart: toIso(i.depart), arrive: toIso(i.arrive) }
  : { type: "break", start: toIso(i.start), end: toIso(i.end), reason: i.reason });
export const fromStored = (items: StoredItem[]): PlanItem[] => items.map((i) =>
  i.type === "set" ? { type: "set", setId: i.set_id, stageId: i.stage_id, arrive: toMin(i.arrive), leave: toMin(i.leave) }
  : i.type === "walk" ? { type: "walk", from: i.from, to: i.to, depart: toMin(i.depart), arrive: toMin(i.arrive) }
  : { type: "break", start: toMin(i.start), end: toMin(i.end), reason: i.reason });

const sha = (x: unknown) => createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 16);

export async function loadWalk(): Promise<WalkMatrix> {
  const rows = must(await db().from("walk_times").select("from_stage,to_stage,minutes")) as { from_stage: string; to_stage: string; minutes: number }[];
  const w: WalkMatrix = {};
  for (const r of rows) (w[r.from_stage] ??= {})[r.to_stage] = r.minutes;
  return w;
}

export async function loadSets(day?: Day): Promise<SetRow[]> {
  let q = db().from("sets").select("id,day,stage_id,artist,members,start_at,end_at").order("start_at");
  if (day) q = q.eq("day", day);
  return must(await q) as SetRow[];
}

interface Clusters { of: Map<string, 0 | 1>; labels: { en: string; th: string }[]; hash: string; clean: boolean }

async function buildClusters(circleId: string, allSets: SetRow[], allPrefs: PrefRow[]): Promise<Clusters> {
  const setById = new Map(allSets.map((s) => [s.id, s]));
  const weight = new Map<string, number>();
  for (const p of allPrefs) {
    const s = setById.get(p.set_id); if (!s) continue;
    weight.set(s.artist, (weight.get(s.artist) ?? 0) + (p.level === "must_see" ? PLANNER.MUST_SEE_WEIGHT : PLANNER.LIKE_WEIGHT));
  }
  const names = [...weight.keys()];
  const tags = names.length ? (must(await db().from("artists").select("name,genre_tags,energy,bpm_range").in("name", names)) as ArtistTags[]) : [];
  const tagBy = new Map(tags.map((t) => [t.name, t]));
  const items = names.map((n) => ({ name: n, weight: weight.get(n)!, vec: artistVector(tagBy.get(n) ?? { name: n, genre_tags: ["Other"], energy: 3, bpm_range: null }) }));
  const of = twoMeans(items);
  const hash = sha([...of.entries()].sort());
  const groups = [0, 1].map((k) => items.filter((i) => of.get(i.name) === k).sort((a, b) => b.weight - a.weight));
  const clean = groups.every((g) => g.length >= 2);

  // Reuse labels if the clusters haven't changed.
  const prev = (await db().from("plan_versions").select("input_hash,label_en,label_th,kind").eq("circle_id", circleId).in("kind", ["cluster_a", "cluster_b"]).order("created_at", { ascending: false }).limit(2)).data ?? [];
  const a = prev.find((p) => p.kind === "cluster_a"), b = prev.find((p) => p.kind === "cluster_b");
  const generic = (l?: string | null) => !l || /^\s*(plan|cluster)\s*[ab12]?\s*$/i.test(l);
  if (a && b && a.input_hash?.endsWith("|" + hash) && b.input_hash?.endsWith("|" + hash) && !generic(a.label_en) && !generic(b.label_en))
    return { of, hash, clean, labels: [{ en: a.label_en, th: a.label_th }, { en: b.label_en, th: b.label_th }] };

  const fallback = groups.map((g, k) => {
    const count = new Map<string, number>();
    for (const it of g) for (const t of tagBy.get(it.name)?.genre_tags ?? []) count.set(t, (count.get(t) ?? 0) + it.weight);
    const top = [...count.entries()].sort((x, y) => y[1] - x[1]).slice(0, 2).map((x) => x[0]);
    if (top.length) { const en = top.join(" & "); return { en, th: en }; }
    return k === 0 ? { en: "Main Stage Energy", th: "สายเมนสเตจ" } : { en: "Deep Cuts Crew", th: "สายขุดเพลงลับ" };
  });
  if (fallback[0].en === fallback[1].en) fallback[1] = { en: `${fallback[1].en} After Dark`, th: `${fallback[1].th} ยามดึก` };
  let labels = fallback;
  if (aiEnabled() && items.length >= 1) {
    try {
      const r = await aiJson<{ a_en: string; a_th: string; b_en: string; b_th: string }>({
        route: "cluster_labels", circleId,
        system: "You name two festival plans for a group of friends at EDC Thailand 2026, one per music-taste cluster. Name each by its overarching genre (e.g. 'Bass & Hardstyle', 'Melodic Techno') or, when the mix is broad, a fun vibe descriptor (e.g. 'Sunset Groovers', 'Bass Face Brigade', 'Trance Family Reunion'). 2-4 words, punchy, and the two names must clearly differ. Never use 'Plan A', 'Plan B' or 'Cluster'. If a cluster is empty or tiny, invent a vibe name for whoever wants something different from the other cluster. Thai labels are a natural Thai rendering and may keep genre words in English.",
        prompt: groups.map((g, k) => `Cluster ${k === 0 ? "A" : "B"}${g.length ? "" : " (empty)"}: ` + g.slice(0, 12).map((i) => `${i.name} [${(tagBy.get(i.name)?.genre_tags ?? []).join(", ")}]`).join("; ")).join("\n"),
        schema: { type: "object", properties: { a_en: { type: "string" }, a_th: { type: "string" }, b_en: { type: "string" }, b_th: { type: "string" } }, required: ["a_en", "a_th", "b_en", "b_th"] },
        maxTokens: 300, timeoutMs: 30_000,
      });
      if (!generic(r.a_en) && !generic(r.b_en) && r.a_en !== r.b_en) labels = [{ en: r.a_en, th: r.a_th || r.a_en }, { en: r.b_en, th: r.b_th || r.b_en }];
    } catch (e) { console.warn("cluster label AI failed", e); }
  }
  return { of, hash, clean, labels };
}

function buildProblem(kind: PlanKind, sets: SetRow[], prefs: PrefRow[], members: MemberRow[], walk: WalkMatrix, clusters: Clusters): Problem {
  const nick = new Map(members.map((m) => [m.id, m.nickname]));
  const psets: PSet[] = sets.map((s) => {
    const ps = prefs.filter((p) => p.set_id === s.id);
    let interest = ps.reduce((a, p) => a + (p.level === "must_see" ? PLANNER.MUST_SEE_WEIGHT : PLANNER.LIKE_WEIGHT), 0);
    if (kind === "cluster_a" || kind === "cluster_b") {
      const mine = clusters.of.get(s.artist) === (kind === "cluster_a" ? 0 : 1);
      interest = mine ? interest * 1.5 : interest * 0.25;
    }
    return { id: s.id, stageId: s.stage_id, start: toMin(s.start_at), end: toMin(s.end_at), interest,
      mustSeeBy: ps.filter((p) => p.level === "must_see").map((p) => nick.get(p.member_id) ?? "?") };
  });
  return { sets: psets, walk, open: Math.min(...psets.map((s) => s.start)), close: Math.max(...psets.map((s) => s.end)) };
}

/* ---------- Claude builds, code validates ---------- */

const STAGE_NAMES = "kinetic-field = Kinetic Field, circuit-grounds = Circuit Grounds, neon-garden = Neon Garden, stereobloom = Stereobloom, bionic-jungle = Bionic Jungle, boombox = Boombox Stage";

const ITEM_SCHEMA = {
  type: "object",
  properties: {
    items: { type: "array", items: { type: "object", properties: {
      type: { type: "string", enum: ["set", "walk", "break"] }, set_id: { type: "string" },
      from: { type: "string" }, to: { type: "string" }, start: { type: "string", description: "HH:MM, use 24:xx for after midnight" },
      end: { type: "string" }, reason: { type: "string" } }, required: ["type", "start", "end"] } },
    explanation_en: { type: "string" }, explanation_th: { type: "string" },
  },
  required: ["items", "explanation_en", "explanation_th"],
};

function parseHHMM(day: Day, s: string): Min {
  const [h, m] = s.split(":").map((x) => parseInt(x, 10));
  const hh = h < 12 ? h + 24 : h;
  return dayBase(day) + hh * 60 + m;
}

function fmt(day: Day, t: Min) { const rel = t - dayBase(day); return `${String(Math.floor(rel / 60)).padStart(2, "0")}:${String(rel % 60).padStart(2, "0")}`; }

async function claudePlan(circleId: string, day: Day, kind: PlanKind, label: string, p: Problem, sets: SetRow[], keep: PlanItem[], from: Min): Promise<{ items: PlanItem[]; en: string; th: string } | null> {
  const byId = new Map(sets.map((s) => [s.id, s]));
  const brk = keep.some((i) => i.type === "break") ? null : findBreakWindow(p, PLANNER.BREAK_DEFAULT, from);
  const lines = p.sets.filter((s) => s.end > from).map((s) => `${s.id} | ${byId.get(s.id)?.artist} | ${s.stageId} | ${fmt(day, s.start)}-${fmt(day, s.end)} | interest ${s.interest}${s.mustSeeBy?.length ? ` | MUST-SEE for ${s.mustSeeBy.join(", ")}` : ""}`);
  const walkLines = Object.entries(p.walk).map(([a, row]) => `${a}: ` + Object.entries(row).map(([b, m]) => `${b} ${m}`).join(", "));
  const keepLines = keep.map((i) => JSON.stringify(i.type === "set" ? { type: "set", set_id: i.setId, start: fmt(day, i.arrive), end: fmt(day, i.leave) } : i.type === "walk" ? { type: "walk", from: i.from, to: i.to, start: fmt(day, i.depart), end: fmt(day, i.arrive) } : { type: "break", start: fmt(day, i.start), end: fmt(day, i.end) }));
  const base = `Plan "${label}" for ${day.toUpperCase()} at EDC Thailand (times Asia/Bangkok, after midnight written 24:xx).
Goal: maximize total time-weighted interest: attending a set from t1 to t2 earns interest × (t2−t1)/set length.
Rules:
- Items in time order, no overlaps, each set item inside its set time and at least ${PLANNER.MIN_SEGMENT_MIN} minutes.
- Every change of stage needs a walk item from→to lasting at least the walk minutes below. No walk needed before the first set.
- Exactly one break of ${PLANNER.BREAK_MIN}-${PLANNER.BREAK_MAX} minutes${brk ? `; use ${fmt(day, brk.start)}-${fmt(day, brk.end)} (the quietest window)` : " (already in the kept items)"}.
- Stay within ${fmt(day, p.open)}-${fmt(day, p.close)}. Plan only from ${fmt(day, from)} onward.${keep.length ? `\n- Start your items with these kept items exactly:\n${keepLines.join("\n")}` : ""}
- Prioritise must-sees. It's fine to cut a set short to catch another set's start.
Explanation: 2-4 sentences for the friends, naming the key trade-offs with artist, stage and friend names, in English and Thai. Never translate artist or stage names. Don't mention scores, "interest" or set ids; say things like "3 of you liked it" or "Mia's must-see".
Stage names: ${STAGE_NAMES}

SETS (id | artist | stage | time | interest):
${lines.join("\n")}

WALK MINUTES:
${walkLines.join("\n")}`;
  let prompt = base;
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await aiJson<{ items: { type: string; set_id?: string; from?: string; to?: string; start: string; end: string; reason?: string }[]; explanation_en: string; explanation_th: string }>({
      route: "plan", circleId, system: "You are a festival route planner. Reply with JSON only.", prompt, schema: ITEM_SCHEMA, maxTokens: 16000, timeoutMs: 120_000, effort: "medium",
    });
    const items: PlanItem[] = r.items.map((i) => {
      const a = parseHHMM(day, i.start), b = parseHHMM(day, i.end);
      if (i.type === "set") return { type: "set", setId: i.set_id ?? "", stageId: byId.get(i.set_id ?? "")?.stage_id ?? "", arrive: a, leave: b };
      if (i.type === "walk") return { type: "walk", from: i.from ?? "", to: i.to ?? "", depart: a, arrive: b };
      return { type: "break", start: a, end: b, reason: i.reason };
    });
    items.sort((x, y) => itemStart(x) - itemStart(y));
    const errs = validatePlan(p, items, { frozenBefore: keep.length ? from : undefined });
    if (!errs.length) return { items, en: r.explanation_en, th: r.explanation_th };
    console.warn(`claude plan ${day}/${kind} attempt ${attempt + 1} invalid:`, errs.slice(0, 5).map((e) => e.message).join("; "));
    prompt = `${base}\n\nYour previous answer:\n${JSON.stringify(r.items)}\n\nIt failed validation:\n${errs.map((e) => "- " + e.message).join("\n")}\nFix it and answer again.`;
  }
  return null;
}

/** Claude explains a plan the solver built (used when Claude's own plan scores lower). */
async function explainPlan(circleId: string, day: Day, p: Problem, items: PlanItem[], sets: SetRow[]) {
  const byId = new Map(sets.map((s) => [s.id, s]));
  const ps = new Map(p.sets.map((s) => [s.id, s]));
  const lines = items.map((i) => i.type === "set" ? `${fmt(day, i.arrive)}-${fmt(day, i.leave)} ${byId.get(i.setId)?.artist} @ ${i.stageId} (interest ${ps.get(i.setId)?.interest}${ps.get(i.setId)?.mustSeeBy?.length ? `, must-see for ${ps.get(i.setId)!.mustSeeBy!.join(", ")}` : ""})` : i.type === "walk" ? `${fmt(day, i.depart)} walk ${i.from} -> ${i.to}` : `${fmt(day, i.start)}-${fmt(day, i.end)} break`);
  const skipped = p.sets.filter((s) => s.interest > 0 && !items.some((i) => i.type === "set" && i.setId === s.id)).sort((a, b) => b.interest - a.interest).slice(0, 6).map((s) => `${byId.get(s.id)?.artist} ${fmt(day, s.start)} (interest ${s.interest})`);
  const r = await aiJson<{ explanation_en: string; explanation_th: string }>({
    route: "explain", circleId, effort: "low", maxTokens: 3000, timeoutMs: 45_000,
    system: `You explain festival plans to a group of friends. 2-4 sentences naming the key trade-offs with artist, stage and friend names. Thai version in natural Thai; never translate artist or stage names. Don't mention scores or "interest"; say how many friends liked a set instead (interest ≈ likes, a must-see counts 3). Stage names: ${STAGE_NAMES}`,
    prompt: `Plan:\n${lines.join("\n")}\n\nSkipped sets people liked:\n${skipped.join("\n") || "none"}`,
    schema: { type: "object", properties: { explanation_en: { type: "string" }, explanation_th: { type: "string" } }, required: ["explanation_en", "explanation_th"] },
  });
  return { en: r.explanation_en, th: r.explanation_th };
}

/** Short, punchy "why this plan": the vibe, the style of music and the stages you'll be at. */
async function pitchPlan(circleId: string, day: Day, label: string, items: PlanItem[], sets: SetRow[]): Promise<{ en: string; th: string }> {
  const byId = new Map(sets.map((s) => [s.id, s]));
  const setItems = items.filter((i): i is Extract<PlanItem, { type: "set" }> => i.type === "set");
  const artists = [...new Set(setItems.map((i) => byId.get(i.setId)?.artist).filter(Boolean))] as string[];
  const tags = artists.length ? ((await db().from("artists").select("name,genre_tags").in("name", artists)).data ?? []) as { name: string; genre_tags: string[] }[] : [];
  const tagBy = new Map(tags.map((t) => [t.name, t.genre_tags ?? []]));
  const lines = setItems.map((i) => `${fmt(day, i.arrive)} ${byId.get(i.setId)?.artist} @ ${i.stageId} [${(tagBy.get(byId.get(i.setId)?.artist ?? "") ?? []).join(", ")}]`);
  const r = await aiJson<{ explanation_en: string; explanation_th: string }>({
    route: "pitch", circleId, effort: "low", maxTokens: 1500, timeoutMs: 45_000,
    system: `You write the one-line pitch for a festival plan shown to a group of friends at EDC Thailand. Max 25 words, punchy and fun, like a flyer: sum up the vibe, the style of music and the stages they'll be at, and name 1-2 headline acts. No trade-offs, no friend names, no times, no numbers or scores. Thai version in natural, casual Thai of similar length; never translate artist or stage names. Stage names: ${STAGE_NAMES}`,
    prompt: `Plan name: ${label}\nSets:\n${lines.join("\n")}`,
    schema: { type: "object", properties: { explanation_en: { type: "string" }, explanation_th: { type: "string" } }, required: ["explanation_en", "explanation_th"] },
  });
  return { en: r.explanation_en, th: r.explanation_th };
}

/* ---------- Deterministic text ---------- */

function fallbackExplanation(day: Day, p: Problem, items: PlanItem[], sets: SetRow[]): { en: string; th: string } {
  const byId = new Map(sets.map((s) => [s.id, s]));
  const ps = new Map(p.sets.map((s) => [s.id, s]));
  const top = items.filter((i): i is Extract<PlanItem, { type: "set" }> => i.type === "set" && (ps.get(i.setId)?.interest ?? 0) > 0)
    .sort((a, b) => (ps.get(b.setId)!.interest) - (ps.get(a.setId)!.interest)).slice(0, 3);
  const brk = items.find((i) => i.type === "break");
  const names = top.map((i) => { const s = ps.get(i.setId)!; return `${byId.get(i.setId)?.artist}${s.mustSeeBy?.length ? ` (${s.mustSeeBy.join(", ")}'s must-see)` : ""}`; });
  const nTh = top.map((i) => { const s = ps.get(i.setId)!; return `${byId.get(i.setId)?.artist}${s.mustSeeBy?.length ? ` (ต้องดูของ ${s.mustSeeBy.join(", ")})` : ""}`; });
  const b = brk && brk.type === "break" ? `${hhmm(brk.start)}-${hhmm(brk.end)}` : "";
  return {
    en: names.length ? `Built around ${names.join(", ")}. Break at ${b}, the quietest stretch for the group.` : `Nobody has hearted anything for this day yet, so this is a placeholder route. Break at ${b}.`,
    th: nTh.length ? `แผนนี้เน้น ${nTh.join(", ")} พักช่วง ${b} ซึ่งเป็นช่วงที่กลุ่มสนใจน้อยที่สุด` : `ยังไม่มีใครกดหัวใจสำหรับวันนี้ จึงเป็นแผนชั่วคราว พักช่วง ${b}`,
  };
}

function diffSummary(prev: PlanItem[] | null, next: PlanItem[], sets: SetRow[]): { en: string; th: string } {
  if (!prev) return { en: "First version.", th: "เวอร์ชันแรก" };
  const byId = new Map(sets.map((s) => [s.id, s]));
  const ids = (xs: PlanItem[]) => new Set(xs.filter((i) => i.type === "set").map((i) => (i as { setId: string }).setId));
  const a = ids(prev), b = ids(next);
  const plus = [...b].filter((x) => !a.has(x)).map((x) => `+ ${byId.get(x)?.artist} ${hhmm(byId.get(x)?.start_at ?? "")}`);
  const minus = [...a].filter((x) => !b.has(x)).map((x) => `− ${byId.get(x)?.artist}`);
  const all = [...plus, ...minus];
  const txt = all.length ? all.join(" / ") : "Times adjusted";
  return { en: txt, th: all.length ? txt : "ปรับเวลา" };
}

/* ---------- Recompute ---------- */

export interface RecomputeResult { kind: string; changed: boolean; source: string; version: number }

export async function recomputeDay(circleId: string, day: Day, opts: { now?: Date; force?: boolean } = {}): Promise<RecomputeResult[]> {
  const now = Math.floor((opts.now ?? new Date()).getTime() / 60000);
  const [allSets, walk] = await Promise.all([loadSets(), loadWalk()]);
  const sets = allSets.filter((s) => s.day === day);
  const members = must(await db().from("members").select("id,nickname").eq("circle_id", circleId)) as MemberRow[];
  const memberIds = members.map((m) => m.id);
  const allPrefs = memberIds.length ? (must(await db().from("prefs").select("member_id,set_id,day,level").in("member_id", memberIds)) as PrefRow[]) : [];
  const prefs = allPrefs.filter((p) => p.day === day);
  const needClusters = (PLAN_KINDS as readonly string[]).some((k) => k.startsWith("cluster"));
  const clusters: Clusters = needClusters ? await buildClusters(circleId, allSets, allPrefs) : { of: new Map(), labels: [], hash: "single", clean: true };

  const results = await Promise.all(PLAN_KINDS.map(async (kind) => {
    const p = buildProblem(kind, sets, prefs, members, walk, clusters);
    const label = kind === "combined" ? { en: "Group plan", th: "แผนของแก๊ง" } : clusters.labels[(kind as string) === "cluster_a" ? 0 : 1];
    const inputHash = sha({ kind, s: p.sets.map((s) => [s.id, s.stageId, s.start, s.end, s.interest, s.mustSeeBy]), walk }) + "|" + clusters.hash;
    const prevRow = (await db().from("plan_versions").select("*").eq("circle_id", circleId).eq("day", day).eq("kind", kind).is("owner_member_id", null).order("version", { ascending: false }).limit(1).maybeSingle()).data;
    if (prevRow && prevRow.input_hash === inputHash && prevRow.label_en === label.en && (prevRow.explanation_en?.length ?? 0) <= 200 && !opts.force) return { kind, changed: false, source: "cache", version: prevRow.version };
    if (prevRow && now >= p.close) return { kind, changed: false, source: "locked", version: prevRow.version };

    const prevItems = prevRow ? fromStored(prevRow.items) : null;
    const cutoff = Math.max(p.open, now + PLANNER.FREEZE_LOOKAHEAD_MIN);
    const keep = prevItems && cutoff > p.open ? prevItems.filter((i) => itemStart(i) < cutoff) : [];
    const frozenBefore = keep.length ? cutoff : undefined;

    const dp = solve(p, { keep, from: cutoff });
    const dpScore = scorePlan(p, dp);
    let items = dp, text: { en: string; th: string } | null = null, source = "solver";
    if (aiEnabled()) {
      try {
        const c = await claudePlan(circleId, day, kind, label.en, p, sets, keep, cutoff);
        if (c) console.warn(`claude plan ${day}/${kind} score ${scorePlan(p, c.items).toFixed(1)} vs solver ${dpScore.toFixed(1)}`);
        if (c && scorePlan(p, c.items) >= dpScore * 0.95) { items = c.items; text = { en: c.en, th: c.th }; source = "claude"; }
        else { text = await explainPlan(circleId, day, p, dp, sets).catch(() => null); if (text) source = "solver+claude"; }
      } catch (e) { console.warn("claude plan failed", kind, e); }
    }
    // Stability: keep the previous plan unless the new one is meaningfully better.
    const upgradeExplanation = prevRow?.source === "solver" && source !== "solver" && scorePlan(p, items) >= scorePlan(p, prevItems ?? []) * 0.97;
    if (prevItems && !upgradeExplanation && !validatePlan(p, prevItems, { frozenBefore }).length && scorePlan(p, items) <= scorePlan(p, prevItems) * (1 + PLANNER.STABILITY_GAIN)) {
      items = prevItems; source = "kept"; text = { en: prevRow!.explanation_en, th: prevRow!.explanation_th };
    }
    // The card shows a short pitch (vibe, style, stages), not the planner's trade-off reasoning.
    if (aiEnabled() && items.some((i) => i.type === "set") && (source !== "kept" || (text?.en.length ?? 0) > 200)) {
      const pitch = await pitchPlan(circleId, day, label.en, items, sets).catch((e) => { console.warn("pitch failed", e); return null; });
      if (pitch) { text = pitch; if (source === "kept") source = "kept+pitch"; }
    }
    text ??= fallbackExplanation(day, p, items, sets);
    const changed = !prevItems || JSON.stringify(prevItems) !== JSON.stringify(items) || prevRow?.label_en !== label.en || (upgradeExplanation && source !== "kept") || source === "kept+pitch";
    const version = (prevRow?.version ?? 0) + (changed ? 1 : 0);
    if (!changed) {
      await db().from("plan_versions").update({ input_hash: inputHash }).eq("id", prevRow!.id);
      return { kind, changed: false, source, version };
    }
    const diff = diffSummary(prevItems, items, sets);
    const explEn = text.en;
    must(await db().from("plan_versions").insert({
      circle_id: circleId, day, kind, version, label_en: label.en, label_th: label.th,
      items: toStored(items), notices: deriveNotices(p, items).map((n) => ({ ...n, ...(n.kind === "walk" ? { depart: toIso(n.depart) } : { at: toIso(n.at) }) })),
      explanation_en: explEn, explanation_th: text.th, diff_summary_en: diff.en, diff_summary_th: diff.th,
      score: scorePlan(p, items), input_hash: inputHash, source,
    }));
    return { kind, changed: true, source, version };
  }));
  return results;
}

/** Called opportunistically (e.g. after a GET). Runs at most one recompute per (circle, day). */
export async function maybeRecompute(circleId: string, day: Day, immediate = false, force = false) {
  const started = new Date().toISOString();
  const { data: claimed } = await db().rpc("claim_recompute", { p_circle: circleId, p_day: day, p_quiet_s: immediate ? 0 : PLANNER.RECOMPUTE_QUIET_MS / 1000, p_min_interval_s: immediate ? 0 : PLANNER.RECOMPUTE_MIN_INTERVAL_MS / 1000 });
  if (!claimed) return false;
  try { await recomputeDay(circleId, day, { force }); }
  finally { await db().rpc("finish_recompute", { p_circle: circleId, p_day: day, p_started: started }); }
  return true;
}

export async function ensurePlans(circleId: string, day: Day) {
  const { count } = await db().from("plan_versions").select("id", { count: "exact", head: true }).eq("circle_id", circleId).eq("day", day);
  if (!count) await db().rpc("mark_dirty", { p_circle: circleId, p_day: day });
  return count ?? 0;
}
