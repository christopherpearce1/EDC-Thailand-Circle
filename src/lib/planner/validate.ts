import { PLANNER } from "./config";
import { densityArray, windowCost, findBreakWindow, setsById } from "./break";
import { itemEnd, itemStart, type PlanItem, type Problem, type Min } from "./types";

export interface ValidationError { index: number | null; code: string; message: string }

export interface ValidateOptions {
  /** Items starting before this are frozen and not checked for break placement. */
  frozenBefore?: Min;
}

export function validatePlan(p: Problem, items: PlanItem[], opts: ValidateOptions = {}): ValidationError[] {
  const errs: ValidationError[] = [];
  const byId = setsById(p.sets);
  const err = (index: number | null, code: string, message: string) => errs.push({ index, code, message });

  let cur: string | null = null; // stage we're at
  let breaks = 0;
  items.forEach((it, i) => {
    const a = itemStart(it), b = itemEnd(it);
    if (!(b > a)) err(i, "empty", `Item ${i} has no duration`);
    if (a < p.open || b > p.close) err(i, "hours", `Item ${i} is outside festival hours`);
    if (i > 0 && a < itemEnd(items[i - 1])) err(i, "overlap", `Item ${i} overlaps item ${i - 1}`);

    if (it.type === "set") {
      const s = byId.get(it.setId);
      if (!s) { err(i, "unknown_set", `Unknown set ${it.setId}`); return; }
      if (it.stageId !== s.stageId) err(i, "stage_mismatch", `Set ${it.setId} is on ${s.stageId}`);
      if (it.arrive < s.start || it.leave > s.end) err(i, "outside_set", `Item ${i} is outside ${it.setId}'s set time`);
      if (it.leave - it.arrive < PLANNER.MIN_SEGMENT_MIN) err(i, "too_short", `Item ${i} is shorter than ${PLANNER.MIN_SEGMENT_MIN} min`);
      if (cur !== null && cur !== s.stageId) err(i, "missing_walk", `Stage change ${cur} → ${s.stageId} without a walk before item ${i}`);
      cur = s.stageId;
    } else if (it.type === "walk") {
      if (cur !== null && it.from !== cur) err(i, "walk_from", `Walk ${i} starts at ${it.from} but you're at ${cur}`);
      const need = p.walk[it.from]?.[it.to];
      if (need === undefined) err(i, "walk_unknown", `No walk time ${it.from} → ${it.to}`);
      else if (it.arrive - it.depart < need) err(i, "walk_short", `Walk ${i} takes ${it.arrive - it.depart} min, needs ${need}`);
      cur = it.to;
    } else {
      breaks++;
      const dur = it.end - it.start;
      if (dur < PLANNER.BREAK_MIN || dur > PLANNER.BREAK_MAX) err(i, "break_length", `Break must be ${PLANNER.BREAK_MIN}–${PLANNER.BREAK_MAX} min`);
      else if (!(opts.frozenBefore && it.start < opts.frozenBefore)) {
        const d = densityArray(p);
        const best = findBreakWindow(p, dur, opts.frozenBefore);
        const mine = windowCost(d, it.start - p.open, dur);
        if (best && mine / dur > best.cost / dur + PLANNER.BREAK_SLACK)
          err(i, "break_placement", `Break isn't in the quietest window (try ${best.start}–${best.end})`);
      }
    }
  });
  if (breaks !== 1) err(null, "break_count", `Plan needs exactly one break, has ${breaks}`);
  return errs;
}

export function scorePlan(p: Problem, items: PlanItem[]): number {
  const byId = setsById(p.sets);
  let s = 0;
  for (const it of items) if (it.type === "set") {
    const set = byId.get(it.setId);
    if (set) s += (set.interest * (it.leave - it.arrive)) / (set.end - set.start);
  }
  return s;
}
