import { PLANNER } from "./config";
import { findBreakWindow } from "./break";
import { itemEnd, type Min, type PlanItem, type Problem, type PSet } from "./types";

export interface SolveOptions {
  /** Items to keep unchanged (the frozen past). Solving continues after the last one. */
  keep?: PlanItem[];
  /** Earliest time to plan from (e.g. now + 30 min). */
  from?: Min;
}

const WALK_PENALTY = 1e-4;
const PRESENCE_BONUS = 1e-6;

type Choice =
  | { k: "idle" }
  | { k: "walk"; to: number; arrive: Min }
  | { k: "set"; set: PSet; leave: Min };

/**
 * Deterministic fallback: exact DP over minutes, state = (time, stage).
 * Always returns a plan that passes validatePlan (given a complete walk matrix).
 */
export function solve(p: Problem, opts: SolveOptions = {}): PlanItem[] {
  const keep = opts.keep ?? [];
  const stages = [...new Set(p.sets.map((s) => s.stageId))].sort();
  const sIdx = new Map(stages.map((s, i) => [s, i]));
  let t0 = Math.max(p.open, opts.from ?? p.open, keep.length ? itemEnd(keep[keep.length - 1]) : p.open);
  t0 = Math.min(t0, p.close);
  let fixedStage: number | null = null;
  for (const it of keep) {
    if (it.type === "set") fixedStage = sIdx.get(it.stageId) ?? null;
    if (it.type === "walk") fixedStage = sIdx.get(it.to) ?? null;
  }
  const hasBreak = keep.some((i) => i.type === "break");
  let brk: { start: Min; end: Min } | null = null;
  if (!hasBreak) {
    brk = findBreakWindow(p, PLANNER.BREAK_DEFAULT, t0);
    if (!brk) {
      for (let d = PLANNER.BREAK_MAX; d >= PLANNER.BREAK_MIN && !brk; d--) brk = findBreakWindow(p, d, t0);
    }
  }
  const inBreak = (a: Min, b: Min) => !!brk && a < brk.end && b > brk.start;

  const N = p.close - t0;
  const S = stages.length;
  const setsByStage: PSet[][] = stages.map((st) => p.sets.filter((s) => s.stageId === st));
  const f = new Float64Array((N + 1) * S);
  const ch: Choice[] = new Array((N + 1) * S);
  const at = (t: number, s: number) => t * S + s;

  for (let ti = N; ti >= 0; ti--) {
    const t = t0 + ti;
    for (let s = 0; s < S; s++) {
      if (ti === N) { f[at(ti, s)] = 0; ch[at(ti, s)] = { k: "idle" }; continue; }
      let best = f[at(ti + 1, s)];
      let choice: Choice = { k: "idle" };
      const breaking = brk && t >= brk.start && t < brk.end;
      if (!breaking) {
        for (let s2 = 0; s2 < S; s2++) {
          if (s2 === s) continue;
          const w = p.walk[stages[s]]?.[stages[s2]];
          if (w === undefined) continue;
          const arr = t + w;
          if (arr > p.close || inBreak(t, arr)) continue;
          const v = f[at(arr - t0, s2)] - WALK_PENALTY;
          if (v > best) { best = v; choice = { k: "walk", to: s2, arrive: arr }; }
        }
        for (const set of setsByStage[s]) {
          if (!(set.start <= t && t < set.end)) continue;
          let maxLeave = Math.min(set.end, p.close);
          if (brk && t < brk.start) maxLeave = Math.min(maxLeave, brk.start);
          const len = set.end - set.start;
          for (let L = t + PLANNER.MIN_SEGMENT_MIN; L <= maxLeave; L++) {
            const v = (set.interest * (L - t)) / len + PRESENCE_BONUS * (L - t) + f[at(L - t0, s)];
            if (v > best + 1e-12) { best = v; choice = { k: "set", set, leave: L }; }
          }
        }
      }
      f[at(ti, s)] = best;
      ch[at(ti, s)] = choice;
    }
  }

  let s = fixedStage ?? 0;
  if (fixedStage === null) for (let k = 1; k < S; k++) if (f[at(0, k)] > f[at(0, s)]) s = k;

  const out: PlanItem[] = [...keep];
  let t = t0;
  let breakAdded = false;
  while (t < p.close) {
    if (brk && !breakAdded && t >= brk.start) {
      out.push({ type: "break", start: brk.start, end: brk.end, reason: "quietest window" });
      breakAdded = true;
    }
    const c = ch[at(t - t0, s)];
    if (c.k === "idle") { t++; continue; }
    if (c.k === "walk") {
      out.push({ type: "walk", from: stages[s], to: stages[c.to], depart: t, arrive: c.arrive });
      s = c.to; t = c.arrive; continue;
    }
    const last = out[out.length - 1];
    if (last && last.type === "set" && last.setId === c.set.id && last.leave === t) last.leave = c.leave;
    else out.push({ type: "set", setId: c.set.id, stageId: c.set.stageId, arrive: t, leave: c.leave });
    t = c.leave;
  }
  if (brk && !breakAdded) out.push({ type: "break", start: brk.start, end: brk.end, reason: "quietest window" });
  return out;
}
