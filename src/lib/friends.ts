/** Friends grid + buddy rule, shared by the Plans screen and the PDF. Pure functions. */
export interface FItem { type: "set" | "walk" | "break"; set_id?: string; stage_id?: string; from?: string; to?: string; arrive?: string; leave?: string; depart?: string; start?: string; end?: string }
export interface MemberPlan { memberId: string; nickname: string; kind: string; items: FItem[]; soloOk?: boolean }

const t = (iso: string) => Math.round(Date.parse(iso) / 60000);
export const SLOT = 5;

/** Where is this plan at minute m? stage id, "walk", "break" or null. */
export function whereAt(items: FItem[], m: number): string | null {
  for (const i of items) {
    if (i.type === "set" && t(i.arrive!) <= m && m < t(i.leave!)) return i.stage_id!;
    if (i.type === "walk" && t(i.depart!) <= m && m < t(i.arrive!)) return "walk";
    if (i.type === "break" && t(i.start!) <= m && m < t(i.end!)) return "break";
  }
  return null;
}

export function slots(open: number, close: number) {
  const out: number[] = [];
  for (let m = open; m < close; m += SLOT) out.push(m);
  return out;
}

export interface AloneStretch { memberId: string; nickname: string; kind: string; start: number; end: number }

/** Stretches ≥ minAlone minutes where a member is at a stage with no friend (walks/breaks don't count). */
export function aloneStretches(plans: MemberPlan[], open: number, close: number, minAlone = 15): AloneStretch[] {
  const out: AloneStretch[] = [];
  if (plans.length < 2) return out;
  const grid = plans.map((p) => slots(open, close).map((m) => whereAt(p.items, m)));
  plans.forEach((p, pi) => {
    if (p.soloOk) return;
    let runStart: number | null = null;
    const ss = slots(open, close);
    ss.forEach((m, si) => {
      const here = grid[pi][si];
      const alone = !!here && here !== "walk" && here !== "break" && !grid.some((g, gi) => gi !== pi && g[si] === here);
      if (alone && runStart === null) runStart = m;
      if ((!alone || si === ss.length - 1) && runStart !== null) {
        const end = alone ? m + SLOT : m;
        if (end - runStart >= minAlone) out.push({ memberId: p.memberId, nickname: p.nickname, kind: p.kind, start: runStart, end });
        runStart = null;
      }
    });
  });
  return out;
}

/** Times where the group of friends at one stage changes (split / regroup), coarse 15-min blocks. */
export function splitPoints(plans: MemberPlan[], open: number, close: number, block = 15) {
  const out: { at: number; groups: { stage: string; who: string[] }[] }[] = [];
  let prevKey = "";
  for (let m = open; m < close; m += block) {
    const g = new Map<string, string[]>();
    for (const p of plans) {
      const w = whereAt(p.items, m) ?? "—";
      g.set(w, [...(g.get(w) ?? []), p.nickname]);
    }
    const groups = [...g.entries()].filter(([s]) => s !== "—").map(([stage, who]) => ({ stage, who })).sort((a, b) => b.who.length - a.who.length);
    const key = groups.map((x) => x.stage + ":" + x.who.join(",")).join("|");
    if (key !== prevKey) out.push({ at: m, groups });
    prevKey = key;
  }
  return out;
}
