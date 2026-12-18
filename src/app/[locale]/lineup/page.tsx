"use client";
import { useEffect, useMemo, useState } from "react";
import { Shell, Avatar, DayTabs } from "@/components/Shell";
import { Icon } from "@/components/Icon";
import { useAudio, useLocale, useMe, useT } from "@/components/ctx";
import { usePoll } from "@/lib/client";
import { useDay } from "@/lib/useDay";
import { usePrefs } from "@/lib/usePrefs";
import { hhmm } from "@/lib/days";
import type { LineupData, SetT } from "@/lib/types";

export default function Lineup() {
  const t = useT(); const l = useLocale(); const { data: me } = useMe(); const audio = useAudio();
  const [day, setDay] = useDay();
  const { data, setData } = usePoll<LineupData>(me ? "/api/lineup" : null, 20000);
  const [stage, setStage] = useState(""); const [genre, setGenre] = useState(""); const [friendsOnly, setFriendsOnly] = useState(false);
  const { mine, pending, write } = usePrefs(me?.me.id, data?.prefs, (f) => setData((d) => (d ? { ...d, prefs: f(d.prefs) } : d)));
  const artists = useMemo(() => new Map((data?.artists ?? []).map((a) => [a.name, a])), [data]);
  useEffect(() => { if (data) audio.prime(data.artists); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const stages = useMemo(() => new Map((data?.stages ?? []).map((s) => [s.id, s.name])), [data]);
  const memberBy = useMemo(() => new Map((me?.members ?? []).map((m) => [m.id, m])), [me]);
  const genres = useMemo(() => [...new Set((data?.artists ?? []).flatMap((a) => a.genre_tags ?? []))].sort(), [data]);

  const rows = (data?.sets ?? []).filter((s) => s.day === day)
    .filter((s) => !stage || s.stage_id === stage)
    .filter((s) => !genre || (artists.get(s.artist)?.genre_tags ?? []).includes(genre))
    .filter((s) => !friendsOnly || data!.prefs.some((p) => p.set_id === s.id && p.member_id !== me?.me.id));

  function star(s: SetT) {
    const cur = mine.get(s.id);
    if (cur === "must_see") return write(s, "like");
    const other = data?.sets.find((x) => x.day === s.day && x.id !== s.id && mine.get(x.id) === "must_see");
    if (other && !confirm(t("mustSeeReplace", { artist: other.artist }))) return;
    write(s, "must_see");
  }

  return (
    <Shell>
      <DayTabs day={day} onChange={setDay} />
      <div className="flex gap-2 mb-3 overflow-x-auto">
        <select value={stage} onChange={(e) => setStage(e.target.value)} className="!w-auto !py-2 text-sm">
          <option value="">{t("allStages")}</option>
          {data?.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select value={genre} onChange={(e) => setGenre(e.target.value)} className="!w-auto !py-2 text-sm">
          <option value="">{t("allGenres")}</option>
          {genres.map((g) => <option key={g}>{g}</option>)}
        </select>
        <button onClick={() => setFriendsOnly((x) => !x)} className={`chip whitespace-nowrap ${friendsOnly ? "!bg-purple" : ""}`}>♥ {t("likedByFriends")}</button>
      </div>
      <div className="flex gap-2 mb-3">
        <button onClick={() => { const mineSets = (data?.sets ?? []).filter((s) => s.day === day && mine.has(s.id)).sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at)); audio.playList(t("playlistMine"), mineSets.map((s) => s.artist)); }}
          disabled={!(data?.sets ?? []).some((s) => s.day === day && mine.has(s.id))} className="btn btn-primary flex-1 !min-h-11 text-sm disabled:opacity-40"><span className="inline-flex items-center gap-2"><Icon name="playlist" size={20} />{t("playMyLikes")}</span></button>
        <button onClick={() => audio.playList(t("playlistDay", { day: day.toUpperCase() }), rows.slice().sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at)).map((s) => s.artist))}
          className="btn btn-ghost flex-1 !min-h-11 text-sm"><span className="inline-flex items-center gap-2"><Icon name="play" size={18} />{t("playAllDay")}</span></button>
      </div>
      {!data && <p className="text-muted">…</p>}
      <ul className="space-y-2">
        {rows.map((s) => {
          const a = artists.get(s.artist);
          const lvl = mine.get(s.id);
          const fans = data!.prefs.filter((p) => p.set_id === s.id);
          return (
            <li key={s.id} className={`flex items-center gap-3 bg-panel rounded-2xl p-2 border ${lvl === "must_see" ? "border-gold" : "border-line"}`}>
              <button onClick={() => audio.play(s.artist)} className={`relative tap rounded-xl overflow-hidden shrink-0 w-14 h-14 bg-panel2 flex items-center justify-center ${audio.playing === s.artist ? "ring-2 ring-purple" : ""}`} aria-label="play">
                {a?.cover_url && <img src={a.cover_url} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} className="absolute inset-0 w-full h-full object-cover opacity-70" />}
                <span className="relative w-9 h-9 rounded-full bg-black/55 flex items-center justify-center"><Icon name={audio.loading === s.artist ? "spinner" : audio.playing === s.artist && !audio.paused ? "pause" : "play"} size={20} /></span>
              </button>
              <div className="flex-1 min-w-0">
                <div className="font-extrabold truncate">{s.artist}</div>
                <div className="text-xs text-muted"><span className="whitespace-nowrap">{hhmm(s.start_at)}–{hhmm(s.end_at)}</span> · <span className="whitespace-nowrap">{stages.get(s.stage_id)}</span></div>
                <div className="flex items-center gap-1 mt-1 flex-wrap">
                  {(a?.genre_tags ?? []).slice(0, 2).map((g) => <span key={g} className="chip !text-[10px] !py-0">{g}{(a?.confidence ?? 1) < 0.5 ? "?" : ""}</span>)}
                  <span className="flex -space-x-1.5 ml-1">
                    {fans.filter((p) => p.member_id !== me?.me.id).slice(0, 8).map((p) => { const m = memberBy.get(p.member_id); return m ? <Avatar key={p.member_id} name={m.nickname} color={m.avatar_color} ring={p.level === "must_see"} size={20} /> : null; })}
                  </span>
                </div>
                {pending[s.id] > 0 && <div className="text-[11px] text-heart">{t("notSaved")}</div>}
              </div>
              <button onClick={() => write(s, lvl ? null : "like")} className={`tap flex items-center justify-center ${lvl ? "text-heart" : "text-muted"}`} aria-label="like"><Icon name={lvl ? "heartFill" : "heart"} size={26} /></button>
              <button onClick={() => star(s)} className={`tap flex items-center justify-center ${lvl === "must_see" ? "text-gold" : "text-muted"}`} aria-label="must-see"><Icon name={lvl === "must_see" ? "starFill" : "star"} size={26} /></button>
            </li>
          );
        })}
      </ul>
      {l === "th" && <div className="h-2" />}
    </Shell>
  );
}
