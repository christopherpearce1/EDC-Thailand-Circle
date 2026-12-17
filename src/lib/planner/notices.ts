import { setsById } from "./break";
import type { Notice, PlanItem, Problem } from "./types";

/** Walk notices and ⚠️ leave-early warnings printed in the plan and the PDF. */
export function deriveNotices(p: Problem, items: PlanItem[]): Notice[] {
  const byId = setsById(p.sets);
  const out: Notice[] = [];
  items.forEach((it, i) => {
    if (it.type !== "walk") return;
    const prev = [...items.slice(0, i)].reverse().find((x) => x.type === "set");
    const next = items.slice(i + 1).find((x) => x.type === "set");
    const minutes = it.arrive - it.depart;
    const prevSet = prev && prev.type === "set" ? byId.get(prev.setId) : undefined;
    const cutShort = prev && prev.type === "set" && prevSet && prev.leave < prevSet.end && prevSet.interest > 0 && prev.leave === it.depart;
    if (cutShort && prev.type === "set") {
      out.push({ kind: "leave_early", setId: prev.setId, at: prev.leave, forSetId: next && next.type === "set" ? next.setId : null, to: it.to, minutes });
    } else {
      out.push({ kind: "walk", to: it.to, depart: it.depart, minutes });
    }
  });
  return out;
}
