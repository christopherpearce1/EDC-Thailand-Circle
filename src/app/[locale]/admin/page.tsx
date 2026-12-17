"use client";
import { useEffect, useState } from "react";
import { Shell } from "@/components/Shell";
import { useMe, useT } from "@/components/ctx";
import { api, usePoll } from "@/lib/client";
import { hhmm } from "@/lib/days";
import type { LineupData, SetT } from "@/lib/types";

interface AdminData { walk: { from_stage: string; to_stage: string; minutes: number }[]; usage: { route: string; input_tokens: number | null; output_tokens: number | null; ok: boolean; at: string }[]; members: { id: string; nickname: string; is_admin: boolean }[]; history: { member_id: string; set_id: string; level: string | null; at: string }[] }

function SetRow({ s, stages, onSave }: { s: SetT; stages: { id: string; name: string }[]; onSave: (b: Record<string, string>) => Promise<void> }) {
  const [artist, setArtist] = useState(s.artist); const [stage, setStage] = useState(s.stage_id);
  const [start, setStart] = useState(hhmm(s.start_at)); const [end, setEnd] = useState(hhmm(s.end_at)); const [ok, setOk] = useState("");
  const toIso = (base: string, v: string) => { const [h] = v.split(":").map(Number); const d = new Date(Date.parse(base.slice(0, 10) + "T00:00:00+07:00") + (h < 12 ? 86400000 : 0)); return `${d.toISOString().slice(0, 10)}T${v}:00+07:00`; };
  const dayBaseIso = s.start_at.slice(0, 10);
  return (
    <div className="grid grid-cols-[1fr_auto] gap-1 bg-panel2 rounded-xl p-2">
      <input value={artist} onChange={(e) => setArtist(e.target.value)} className="!py-1" />
      <button className="btn btn-primary !min-h-9 text-xs" onClick={async () => { await onSave({ id: s.id, artist, stage_id: stage, start_at: toIso(dayBaseIso, start), end_at: toIso(dayBaseIso, end) }); setOk("✓"); }}>Save {ok}</button>
      <div className="flex gap-1 col-span-2">
        <select value={stage} onChange={(e) => setStage(e.target.value)} className="!py-1 text-xs">{stages.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        <input value={start} onChange={(e) => setStart(e.target.value)} className="!py-1 !w-20" />
        <input value={end} onChange={(e) => setEnd(e.target.value)} className="!py-1 !w-20" />
      </div>
    </div>
  );
}

export default function Admin() {
  const t = useT(); const { data: me, reload: reloadMe } = useMe();
  const { data, reload } = usePoll<AdminData>(me?.me.is_admin ? "/api/admin" : null, 0);
  const { data: lu, reload: reloadLu } = usePoll<LineupData>(me ? "/api/lineup" : null, 0);
  const [day, setDay] = useState<"fri" | "sat" | "sun">("fri"); const [q, setQ] = useState(""); const [msg, setMsg] = useState("");
  const [meet, setMeet] = useState({ place: "", time: "", note: "" });
  useEffect(() => { const m = me?.circle.meetup_spots?.[day]; setMeet({ place: m?.place ?? "", time: m?.time ?? "", note: m?.note ?? "" }); }, [me, day]);
  if (me && !me.me.is_admin) return <Shell>Admins only.</Shell>;
  const post = async (b: Record<string, unknown>) => { try { await api("/api/admin", { method: "POST", json: b }); setMsg("✓ saved"); } catch (e) { setMsg((e as Error).message); } };
  const totals = (data?.usage ?? []).reduce((a, u) => ({ i: a.i + (u.input_tokens ?? 0), o: a.o + (u.output_tokens ?? 0), n: a.n + 1 }), { i: 0, o: 0, n: 0 });
  const walk = new Map((data?.walk ?? []).map((w) => [`${w.from_stage}|${w.to_stage}`, w.minutes]));
  const nick = new Map((data?.members ?? []).map((m) => [m.id, m.nickname]));
  const setName = new Map((lu?.sets ?? []).map((s) => [s.id, s.artist]));
  return (
    <Shell banner={false}>
      {msg && <p className="text-yellow text-sm mb-2">{msg}</p>}
      <div className="flex gap-2 mb-3">{(["fri", "sat", "sun"] as const).map((d) => <button key={d} onClick={() => setDay(d)} className={`btn flex-1 ${d === day ? "btn-primary" : "btn-ghost"}`}>{t(d)}</button>)}</div>
      <section className="bg-panel rounded-2xl p-3 border border-line mb-3 space-y-2">
        <button className="btn btn-yellow w-full" onClick={async () => { setMsg("…"); try { await api("/api/plans/recompute", { method: "POST", json: { day } }); setMsg("✓ recomputed"); } catch (e) { setMsg((e as Error).message); } }}>{t("forceRecompute")} ({t(day)})</button>
        <h3 className="font-bold">{t("meetup")} ({t(day)})</h3>
        <input placeholder={t("place")} value={meet.place} onChange={(e) => setMeet({ ...meet, place: e.target.value })} />
        <div className="flex gap-2"><input placeholder={t("time")} value={meet.time} onChange={(e) => setMeet({ ...meet, time: e.target.value })} /><input placeholder={t("note")} value={meet.note} onChange={(e) => setMeet({ ...meet, note: e.target.value })} /></div>
        <button className="btn btn-primary w-full" onClick={async () => { await post({ action: "meetup", day, ...meet }); reloadMe(); }}>{t("save")}</button>
      </section>
      <section className="bg-panel rounded-2xl p-3 border border-line mb-3">
        <h3 className="font-bold mb-2">{t("members")}</h3>
        {data?.members.map((m) => (
          <div key={m.id} className="flex items-center gap-2 py-1 text-sm"><span className="flex-1">{m.nickname}{m.is_admin ? " (admin)" : ""}</span>
            <button className="chip" onClick={async () => { await post({ action: "promote", member_id: m.id, is_admin: !m.is_admin }); reload(); }}>{m.is_admin ? t("demote") : t("promote")}</button>
            {m.id !== me?.me.id && <button className="chip text-heart" onClick={async () => { if (confirm(`${t("remove")} ${m.nickname}?`)) { await post({ action: "remove", member_id: m.id }); reload(); } }}>{t("remove")}</button>}
          </div>
        ))}
        <button className="btn btn-ghost w-full mt-2" onClick={async () => { if (confirm(t("regenInvite") + "?")) { await post({ action: "regen_invite" }); reloadMe(); } }}>{t("regenInvite")}</button>
      </section>
      <section className="bg-panel rounded-2xl p-3 border border-line mb-3">
        <h3 className="font-bold mb-2">{t("editSets")} ({t(day)})</h3>
        <input placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} className="mb-2" />
        <div className="space-y-2">{lu?.sets.filter((s) => s.day === day && s.artist.toLowerCase().includes(q.toLowerCase())).map((s) => <SetRow key={s.id + s.start_at} s={s} stages={lu.stages} onSave={async (b) => { await post({ action: "edit_set", ...b }); reloadLu(); }} />)}</div>
      </section>
      <section className="bg-panel rounded-2xl p-3 border border-line mb-3 overflow-x-auto">
        <h3 className="font-bold mb-2">{t("walkTimes")} <span className="text-xs text-muted">{t("estimatedWalks")}</span></h3>
        <table className="text-xs"><thead><tr><th />{lu?.stages.map((s) => <th key={s.id} className="px-1">{s.name.split(" ")[0]}</th>)}</tr></thead>
          <tbody>{lu?.stages.map((a) => <tr key={a.id}><th className="text-left pr-1">{a.name.split(" ")[0]}</th>{lu.stages.map((b) => <td key={b.id} className="p-0.5">{a.id === b.id ? "–" :
            <input defaultValue={walk.get(`${a.id}|${b.id}`)} key={`${a.id}${b.id}${walk.get(`${a.id}|${b.id}`)}`} className="!w-12 !p-1 text-center" inputMode="numeric" onBlur={async (e) => { if (Number(e.target.value) !== walk.get(`${a.id}|${b.id}`)) { await post({ action: "walk", from: a.id, to: b.id, minutes: Number(e.target.value) }); reload(); } }} />}</td>)}</tr>)}</tbody></table>
      </section>
      <section className="bg-panel rounded-2xl p-3 border border-line mb-3 text-sm">
        <h3 className="font-bold mb-1">{t("aiUsage")}</h3>
        <p>{totals.n} calls · {totals.i.toLocaleString()} in / {totals.o.toLocaleString()} out tokens</p>
        <h3 className="font-bold mt-3 mb-1">History</h3>
        <ul className="text-xs text-muted max-h-60 overflow-y-auto">{data?.history.map((h, i) => <li key={i}>{new Date(h.at).toLocaleTimeString()} · {nick.get(h.member_id)} · {setName.get(h.set_id)} → {h.level ?? "—"}</li>)}</ul>
      </section>
    </Shell>
  );
}
