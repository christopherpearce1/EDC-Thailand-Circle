import { PLANNER } from "./config";
import type { Min, PSet, Problem } from "./types";

/** Interest density at minute t: the best set you'd be missing. */
export function densityArray(p: Problem): number[] {
  const n = p.close - p.open;
  const d = new Array<number>(n).fill(0);
  for (const s of p.sets) {
    const a = Math.max(s.start, p.open) - p.open;
    const b = Math.min(s.end, p.close) - p.open;
    for (let t = a; t < b; t++) if (s.interest > d[t]) d[t] = s.interest;
  }
  return d;
}

export function windowCost(d: number[], startOff: number, dur: number): number {
  let c = 0;
  for (let t = startOff; t < startOff + dur; t++) c += d[t] ?? 0;
  return c;
}

/** Cheapest break window of `dur` minutes starting at or after `from`. */
export function findBreakWindow(p: Problem, dur: number = PLANNER.BREAK_DEFAULT, from?: Min): { start: Min; end: Min; cost: number } | null {
  const d = densityArray(p);
  const lo = Math.max((from ?? p.open) - p.open, PLANNER.BREAK_EDGE_BUFFER_MIN);
  let hi = p.close - p.open - PLANNER.BREAK_EDGE_BUFFER_MIN - dur;
  // Late in the night (frozen past) the buffer may leave no room; relax it.
  if (hi < lo) hi = p.close - p.open - dur;
  let best: { start: Min; end: Min; cost: number } | null = null;
  for (let s = lo; s <= hi; s++) {
    const c = windowCost(d, s, dur);
    if (!best || c < best.cost) best = { start: p.open + s, end: p.open + s + dur, cost: c };
  }
  return best;
}

export function setsById(sets: PSet[]) {
  return new Map(sets.map((s) => [s.id, s]));
}
