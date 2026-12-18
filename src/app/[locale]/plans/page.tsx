"use client";
import Link from "next/link";
import { useMemo } from "react";
import { Shell, Avatar, DayTabs } from "@/components/Shell";
import { Timeline } from "@/components/Timeline";
import { useAudio, useLocale, useMe, useT } from "@/components/ctx";
import { Icon } from "@/components/Icon";
import { api, usePoll } from "@/lib/client";
import { useDay } from "@/lib/useDay";
import { hhmm } from "@/lib/days";
import { KIND_ORDER, type PlansData } from "@/lib/planView";
import type { LineupData } from "@/lib/types";

export default function Plans() {
  const t = useT(); const l = useLocale(); const { data: me, reload: reloadMe } = useMe(); const audio = useAudio();
  const [day, setDay] = useDay();
  const { data, reload } = usePoll<PlansData>(me ? `/api/plans?day=${day}` : null, 15000);
  const { data: lu } = usePoll<LineupData>(me ? "/api/lineup" : null, 0);
  const sets = useMemo(() => new Map((lu?.sets ?? []).map((s) => [s.id, s])), [lu]);
  const stages = useMemo(() => new Map((lu?.stages ?? []).map((s) => [s.id, s.name])), [lu]);
  const nick = useMemo(() => new Map((me?.members ?? []).map((m) => [m.id, m.nickname])), [me]);
  const mustSeeBy = (setId: string) => (lu?.prefs ?? []).filter((p) => p.set_id === setId && p.level === "must_see").map((p) => nick.get(p.member_id) ?? "?");
  const plans = (data?.plans ?? []).slice().sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
  const myKind = data?.myChoice ?? "combined";
  const popular = useMemo(() => {
    const c = new Map<string, number>();
    for (const m of data?.members ?? []) c.set(m.choice ?? "combined", (c.get(m.choice ?? "combined") ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "combined";
  }, [data]);

  async function pick(kind: string) { await api("/api/plans/choose", { method: "POST", json: { day, kind } }); reload(); }
  async function solo() { await api("/api/me", { method: "PATCH", json: { solo_ok: { [day]: true } } }); reloadMe(); reload(); }
  const label = (p: { label_en: string; label_th: string }) => (l === "th" ? p.label_th || p.label_en : p.label_en);

  return (
    <Shell>
      <DayTabs day={day} onChange={setDay} />
      {data?.stale && <Link href={`/${l}/pdf`} className="block bg-heart text-white font-bold rounded-xl p-3 mb-3">⚠️ {t("staleBanner")}{data.myPlan ? <div className="text-xs font-normal mt-1">{l === "th" ? data.myPlan.diff_summary_th : data.myPlan.diff_summary_en}</div> : null}</Link>}
      {data?.updating && plans.length > 0 && <p className="text-xs text-yellow mb-2">⟳ {t("updatingPlans")}</p>}
      {data && plans.length === 0 && <p className="text-yellow">⟳ {t("generatingPlans")}</p>}
      {data?.alone.filter((a) => a.memberId === me?.me.id || true).map((a, i) => (
        <div key={i} className="bg-panel2 border border-yellow rounded-xl p-3 mb-2 text-sm">
          🧍 {t("aloneWarning", { name: a.nickname, from: hhmm(a.start), to: hhmm(a.end), plan: label(plans.find((p) => p.kind === a.kind) ?? { label_en: a.kind, label_th: a.kind }) })}
          {a.memberId === me?.me.id && <div className="flex gap-2 mt-2">
            {popular !== myKind && <button className="btn btn-ghost !min-h-10 text-xs" onClick={() => pick(popular)}>{t("switchToPopular")}</button>}
            <button className="btn btn-ghost !min-h-10 text-xs" onClick={solo}>{t("fineSolo")}</button>
          </div>}
        </div>
      ))}
      <div className="space-y-4">
        {plans.map((p) => {
          const pickers = (data?.members ?? []).filter((m) => (m.choice ?? "combined") === p.kind);
          const mine = myKind === p.kind;
          return (
            <section key={p.id} className={`bg-panel rounded-2xl p-3 border ${mine ? "border-yellow" : "border-line"}`}>
              <div className="flex items-center justify-between gap-2 mb-1">
                <h2 className="text-xl font-extrabold">{label(p)}</h2>
                <span className="chip">{t("version", { n: p.version })}</span>
              </div>
              <div className="flex items-center gap-1 mb-2 text-xs text-muted">{t("whoPicked")}: <span className="flex -space-x-1">{pickers.map((m) => <Avatar key={m.id} name={m.nickname} color={m.avatar_color} size={20} />)}</span></div>
              <p className="text-sm text-muted mb-3"><b className="text-white">{t("explanation")}:</b> {l === "th" ? p.explanation_th : p.explanation_en}</p>
              <button onClick={() => audio.playList(label(p), p.items.filter((i) => i.type === "set").map((i) => sets.get((i as { set_id: string }).set_id)?.artist).filter((x): x is string => !!x))}
                className="btn btn-ghost w-full !min-h-11 text-sm mb-3"><span className="inline-flex items-center gap-2"><Icon name="playlist" size={20} />{t("playPlan")}</span></button>
              <Timeline plan={p} sets={sets} stages={stages} mustSeeBy={mustSeeBy} />
              <button disabled={mine} onClick={() => pick(p.kind)} className={`btn w-full mt-3 ${mine ? "btn-yellow" : "btn-primary"}`}>{mine ? `✓ ${t("picked")}` : t("pickPlan")}</button>
            </section>
          );
        })}
      </div>
      {data && data.splits.length > 1 && (
        <section className="bg-panel rounded-2xl p-3 border border-line mt-4">
          <h3 className="font-bold mb-2">{t("splitRegroup")}</h3>
          <ul className="text-sm space-y-1">
            {data.splits.slice(1).map((s, i) => (
              <li key={i}><b>{hhmm(s.at)}</b> · {s.groups.map((g) => `${g.stage === "walk" ? "🚶" : g.stage === "break" ? "☕" : stages.get(g.stage) ?? g.stage}: ${g.who.join(", ")}`).join(" | ")}</li>
            ))}
          </ul>
        </section>
      )}
    </Shell>
  );
}
