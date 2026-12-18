// Close-call alternatives for a single group plan: for each set in the plan, other sets at the same
// time whose vote count is close to the chosen one. Votes = friends who liked or must-saw a set.

export interface Alt { set_id: string; votes: number }
type Item = { type: string; set_id?: string; arrive?: string; leave?: string };
type SetLite = { id: string; start_at: string; end_at: string };

export function votesBySet(prefs: { set_id: string; member_id: string }[]): Record<string, number> {
  const by = new Map<string, Set<string>>();
  for (const p of prefs) { if (!by.has(p.set_id)) by.set(p.set_id, new Set()); by.get(p.set_id)!.add(p.member_id); }
  return Object.fromEntries([...by].map(([k, v]) => [k, v.size]));
}

/** Close = within max(1, 25% of the winner's votes), and at least 1 vote. One per slot. */
export function closeAlternatives(items: Item[], sets: SetLite[], votes: Record<string, number>): Record<string, Alt[]> {
  const inPlan = new Set(items.filter((i) => i.type === "set").map((i) => i.set_id!));
  // Each contender is shown once, next to the plan slot it overlaps most.
  const best = new Map<string, { slot: string; overlap: number; votes: number }>();
  for (const i of items) {
    if (i.type !== "set" || !i.set_id) continue;
    const a = Date.parse(i.arrive!), b = Date.parse(i.leave!);
    const mine = votes[i.set_id] ?? 0;
    const margin = Math.max(1, Math.floor(mine * 0.25));
    for (const s of sets) {
      const v = votes[s.id] ?? 0;
      if (inPlan.has(s.id) || v < 1 || v < mine - margin) continue;
      const overlap = Math.min(b, Date.parse(s.end_at)) - Math.max(a, Date.parse(s.start_at));
      if (overlap < 20 * 60_000) continue;
      const cur = best.get(s.id);
      if (!cur || overlap > cur.overlap) best.set(s.id, { slot: i.set_id, overlap, votes: v });
    }
  }
  const out: Record<string, Alt[]> = {};
  for (const [id, x] of best) (out[x.slot] ??= []).push({ set_id: id, votes: x.votes });
  for (const k of Object.keys(out)) out[k] = out[k].sort((x, y) => y.votes - x.votes).slice(0, 1); // the strongest contender per slot
  return out;
}
