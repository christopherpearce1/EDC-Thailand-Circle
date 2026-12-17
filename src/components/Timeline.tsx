"use client";
import { hhmm } from "@/lib/days";
import type { PlanRow } from "@/lib/planView";
import type { SetT } from "@/lib/types";
import { useT } from "./ctx";

export function Timeline({ plan, sets, stages, mustSeeBy }: { plan: PlanRow; sets: Map<string, SetT>; stages: Map<string, string>; mustSeeBy: (setId: string) => string[] }) {
  const t = useT();
  const leaveBy = new Map(plan.notices.filter((n) => n.kind === "leave_early").map((n) => [n.setId!, n]));
  return (
    <ol className="space-y-1.5 text-sm">
      {plan.items.map((i, k) => {
        if (i.type === "set") {
          const s = sets.get(i.set_id!); const partial = s && (Date.parse(i.arrive!) !== Date.parse(s.start_at) || Date.parse(i.leave!) !== Date.parse(s.end_at));
          const ms = mustSeeBy(i.set_id!); const le = leaveBy.get(i.set_id!);
          return (
            <li key={k} className={`rounded-xl px-3 py-2 ${ms.length ? "bg-gold/15 border border-gold" : "bg-panel2"}`}>
              <div className="flex justify-between gap-2"><b className="truncate">{ms.length ? "★ " : ""}{s?.artist}</b><span className="text-muted whitespace-nowrap">{hhmm(i.arrive!)}–{hhmm(i.leave!)}</span></div>
              <div className="text-xs text-muted">{stages.get(i.stage_id!)}{partial ? ` · ${t("partial")}` : ""}{ms.length ? ` · ${t("mustSeeOf", { who: ms.join(", ") })}` : ""}</div>
              {le && <div className="text-xs text-yellow mt-1">⚠️ {t("leaveEarly", { artist: s?.artist ?? "", time: hhmm(le.at!), next: sets.get(le.forSetId ?? "")?.artist ?? stages.get(le.to) ?? "" })}</div>}
            </li>
          );
        }
        if (i.type === "walk") return <li key={k} className="px-3 text-xs text-muted">🚶 {t("walkTo", { stage: stages.get(i.to!) ?? i.to!, time: hhmm(i.depart!), min: Math.round((Date.parse(i.arrive!) - Date.parse(i.depart!)) / 60000) })}</li>;
        return <li key={k} className="px-3 py-1 text-xs text-yellow">☕ {t("breakLabel")} {hhmm(i.start!)}–{hhmm(i.end!)}</li>;
      })}
    </ol>
  );
}
