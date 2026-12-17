"use client";
import { useMemo, useState } from "react";
import { Shell, Avatar, DayTabs } from "@/components/Shell";
import { useLocale, useMe, useT } from "@/components/ctx";
import { usePoll } from "@/lib/client";
import { useDay } from "@/lib/useDay";
import { hhmm } from "@/lib/days";
import type { LineupData } from "@/lib/types";
import type { PlansData } from "@/lib/planView";

export default function Group() {
  const t = useT(); const l = useLocale(); const { data: me } = useMe();
  const [day, setDay] = useDay();
  const { data } = usePoll<LineupData>(me ? "/api/lineup" : null, 20000);
  const { data: plans } = usePoll<PlansData>(me ? `/api/plans?day=${day}` : null, 20000);
  const [sel, setSel] = useState<string | null>(null);
  const memberBy = useMemo(() => new Map((me?.members ?? []).map((m) => [m.id, m])), [me]);
  const sets = (data?.sets ?? []).filter((s) => s.day === day);
  const score = (id: string) => (data?.prefs ?? []).filter((p) => p.set_id === id).reduce((a, p) => a + (p.level === "must_see" ? 3 : 1), 0);
  const max = Math.max(1, ...sets.map((s) => score(s.id)));
  const open = sets.length ? Math.min(...sets.map((s) => Date.parse(s.start_at))) : 0;
  const close = sets.length ? Math.max(...sets.map((s) => Date.parse(s.end_at))) : 0;
  const PX = 1.4; // px per minute
  const selected = sets.find((s) => s.id === sel);
  const label = (k: string) => { const p = plans?.plans.find((x) => x.kind === k); return p ? (l === "th" ? p.label_th || p.label_en : p.label_en) : k; };

  return (
    <Shell>
      <DayTabs day={day} onChange={setDay} />
      {plans && (
        <section className="bg-panel rounded-2xl p-3 border border-line mb-3 text-sm">
          {plans.members.map((m) => <div key={m.id} className="flex items-center gap-2 py-0.5"><Avatar name={m.nickname} color={m.avatar_color} size={20} /><b>{m.nickname}</b><span className="text-muted">→ {label(m.choice ?? "combined")}</span></div>)}
          {plans.alone.map((a, i) => <div key={i} className="text-yellow mt-1">🧍 {t("aloneWarning", { name: a.nickname, from: hhmm(a.start), to: hhmm(a.end), plan: label(a.kind) })}</div>)}
        </section>
      )}
      <p className="text-xs text-muted mb-2">{t("heatmapHint")}</p>
      {selected && (
        <div className="sticky top-24 z-20 bg-panel2 border border-purple rounded-xl p-3 mb-2 text-sm" onClick={() => setSel(null)}>
          <b>{selected.artist}</b> {hhmm(selected.start_at)}–{hhmm(selected.end_at)}
          <div className="flex flex-wrap gap-2 mt-1">{(data?.prefs ?? []).filter((p) => p.set_id === sel).map((p) => { const m = memberBy.get(p.member_id); return m ? <span key={p.member_id} className="flex items-center gap-1"><Avatar name={m.nickname} color={m.avatar_color} ring={p.level === "must_see"} size={20} />{m.nickname}{p.level === "must_see" ? " ★" : ""}</span> : null; })}</div>
        </div>
      )}
      <div className="overflow-x-auto">
        <div className="grid gap-1 min-w-[560px]" style={{ gridTemplateColumns: `36px repeat(${data?.stages.length ?? 6}, 1fr)` }}>
          <div />
          {data?.stages.map((s) => <div key={s.id} className="text-[10px] font-bold text-center truncate">{s.name}</div>)}
          <div className="relative" style={{ height: (close - open) / 60000 * PX }}>
            {Array.from({ length: Math.ceil((close - open) / 3600000) }, (_, i) => <div key={i} className="absolute text-[10px] text-muted" style={{ top: i * 60 * PX }}>{hhmm(new Date(open + i * 3600000).toISOString())}</div>)}
          </div>
          {data?.stages.map((st) => (
            <div key={st.id} className="relative" style={{ height: (close - open) / 60000 * PX }}>
              {sets.filter((s) => s.stage_id === st.id).map((s) => {
                const sc = score(s.id); const ms = (data?.prefs ?? []).some((p) => p.set_id === s.id && p.level === "must_see");
                return (
                  <button key={s.id} onClick={() => setSel(s.id)} className={`absolute left-0 right-0 rounded-md text-[10px] leading-tight p-1 text-left overflow-hidden ${ms ? "ring-2 ring-gold" : ""}`}
                    style={{ top: (Date.parse(s.start_at) - open) / 60000 * PX, height: (Date.parse(s.end_at) - Date.parse(s.start_at)) / 60000 * PX - 2, background: `rgba(123,44,255,${0.12 + 0.88 * sc / max})` }}>
                    <b>{s.artist}</b>{sc ? ` · ${sc}` : ""}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </Shell>
  );
}
