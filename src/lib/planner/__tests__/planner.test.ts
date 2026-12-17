import { describe, expect, it } from "vitest";
import lineup from "../../../../data/lineup.json";
import walk from "../../../../data/walk_times.json";
import { itemStart, deriveNotices, findBreakWindow, scorePlan, solve, toMin, validatePlan, type PlanItem, type Problem, type PSet } from "..";

const H = (h: number, m = 0) => toMin(`2026-12-18T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00+07:00`);
const AM = (h: number, m = 0) => toMin(`2026-12-19T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00+07:00`);
const W = { A: { B: 8 }, B: { A: 8 } };

function prob(sets: PSet[], open = H(16), close = AM(0, 30)): Problem {
  return { sets, walk: W, open, close };
}
const ok = (p: Problem, items: PlanItem[]) => expect(validatePlan(p, items)).toEqual([]);

describe("validator", () => {
  const p = prob([
    { id: "a1", stageId: "A", start: H(16), end: H(18), interest: 0 },
    { id: "a2", stageId: "A", start: H(18), end: H(20), interest: 5 },
    { id: "b1", stageId: "B", start: H(16), end: H(20), interest: 0 },
    { id: "b2", stageId: "B", start: H(20), end: AM(0, 30), interest: 1 },
    { id: "a3", stageId: "A", start: H(20), end: AM(0, 30), interest: 1 },
  ]);

  it("flags a stage switch without a walk", () => {
    const items: PlanItem[] = [
      { type: "set", setId: "a2", stageId: "A", arrive: H(18), leave: H(20) },
      { type: "set", setId: "b2", stageId: "B", arrive: H(20), leave: H(21) },
    ];
    expect(validatePlan(p, items).map((e) => e.code)).toContain("missing_walk");
  });

  it("flags a walk that is too short", () => {
    const items: PlanItem[] = [
      { type: "set", setId: "a2", stageId: "A", arrive: H(18), leave: H(20) },
      { type: "walk", from: "A", to: "B", depart: H(20), arrive: H(20, 5) },
      { type: "set", setId: "b2", stageId: "B", arrive: H(20, 5), leave: H(21) },
    ];
    expect(validatePlan(p, items).map((e) => e.code)).toContain("walk_short");
  });

  it("enforces the 10-minute minimum segment", () => {
    const items: PlanItem[] = [{ type: "set", setId: "a2", stageId: "A", arrive: H(18), leave: H(18, 9) }];
    expect(validatePlan(p, items).map((e) => e.code)).toContain("too_short");
  });

  it("requires exactly one break of 20-30 min", () => {
    const items: PlanItem[] = [{ type: "set", setId: "a2", stageId: "A", arrive: H(18), leave: H(20) }];
    expect(validatePlan(p, items).map((e) => e.code)).toContain("break_count");
    const long: PlanItem[] = [{ type: "break", start: H(17), end: H(17, 40) }];
    expect(validatePlan(p, long).map((e) => e.code)).toContain("break_length");
  });

  it("flags a break in a busy window", () => {
    const items: PlanItem[] = [{ type: "break", start: H(18, 30), end: H(18, 55) }];
    expect(validatePlan(p, items).map((e) => e.code)).toContain("break_placement");
  });

  it("accepts sets that cross midnight", () => {
    const brk = findBreakWindow(p)!;
    const items: PlanItem[] = [
      { type: "break", start: brk.start, end: brk.end },
      { type: "set", setId: "a3", stageId: "A", arrive: AM(0, 0), leave: AM(0, 30) },
    ];
    items.sort((x, y) => itemStart(x) - itemStart(y));
    ok(p, items);
  });
});

describe("fallback solver", () => {
  it("walks between stages and catches the higher-interest set", () => {
    const p = prob([
      { id: "a", stageId: "A", start: H(20), end: H(21), interest: 1 },
      { id: "b", stageId: "B", start: H(21), end: H(22), interest: 5 },
      { id: "q", stageId: "A", start: H(16), end: H(20), interest: 0 },
    ]);
    const plan = solve(p);
    ok(p, plan);
    expect(plan.some((i) => i.type === "walk" && i.to === "B")).toBe(true);
    expect(plan.some((i) => i.type === "set" && i.setId === "b" && i.arrive === H(21) && i.leave === H(22))).toBe(true);
  });

  it("back-to-back must-see conflict produces a leave-early notice", () => {
    const p = prob([
      { id: "x", stageId: "A", start: H(20), end: H(21), interest: 3, mustSeeBy: ["mia"] },
      { id: "y", stageId: "B", start: H(21), end: H(22), interest: 6, mustSeeBy: ["jo"] },
    ]);
    const plan = solve(p);
    ok(p, plan);
    const x = plan.find((i) => i.type === "set" && i.setId === "x");
    expect(x && x.type === "set" && x.leave).toBe(H(20, 52));
    const n = deriveNotices(p, plan);
    expect(n).toContainEqual(expect.objectContaining({ kind: "leave_early", setId: "x", at: H(20, 52), forSetId: "y" }));
  });

  it("keeps frozen items and only replans the future", () => {
    const p = prob([
      { id: "a", stageId: "A", start: H(16), end: AM(0, 30), interest: 1 },
      { id: "b", stageId: "B", start: H(16), end: AM(0, 30), interest: 2 },
    ]);
    const keep: PlanItem[] = [{ type: "set", setId: "a", stageId: "A", arrive: H(16), leave: H(21) }];
    const plan = solve(p, { keep, from: H(21, 30) });
    expect(plan[0]).toEqual(keep[0]);
    expect(plan.slice(1).every((i) => (i.type === "set" ? i.arrive : i.type === "walk" ? i.depart : i.start) >= H(21, 30))).toBe(true);
    expect(validatePlan(p, plan, { frozenBefore: H(21, 30) })).toEqual([]);
  });

  it("produces valid plans for every day of the real lineup with random interest", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (const day of ["fri", "sat", "sun"]) {
      const sets: PSet[] = lineup.sets.filter((s) => s.day === day).map((s) => ({
        id: s.id, stageId: s.stage_id, start: toMin(s.start), end: toMin(s.end), interest: Math.floor(rnd() * 12),
      }));
      const open = Math.min(...sets.map((s) => s.start));
      const close = Math.max(...sets.map((s) => s.end));
      const p: Problem = { sets, walk: walk.minutes, open, close };
      const t = Date.now();
      const plan = solve(p);
      expect(Date.now() - t).toBeLessThan(3000);
      expect(validatePlan(p, plan)).toEqual([]);
      expect(scorePlan(p, plan)).toBeGreaterThan(0);
    }
  });
});
