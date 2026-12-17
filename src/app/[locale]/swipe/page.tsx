"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Shell, DayTabs } from "@/components/Shell";
import { useAudio, useLocale, useMe, useT } from "@/components/ctx";
import { usePoll } from "@/lib/client";
import { useDay } from "@/lib/useDay";
import { usePrefs } from "@/lib/usePrefs";
import { hhmm } from "@/lib/days";
import type { LineupData, SetT } from "@/lib/types";

export default function Swipe() {
  const t = useT(); const l = useLocale(); const { data: me } = useMe(); const audio = useAudio();
  const [day, setDay] = useDay();
  const { data, setData } = usePoll<LineupData>(me ? "/api/lineup" : null, 0);
  const { mine, write } = usePrefs(me?.me.id, data?.prefs, (f) => setData((d) => (d ? { ...d, prefs: f(d.prefs) } : d)));
  const [idx, setIdx] = useState(0); const [started, setStarted] = useState(false);
  const [dx, setDx] = useState(0); const [dy, setDy] = useState(0); const start = useRef<{ x: number; y: number } | null>(null);
  const artists = useMemo(() => new Map((data?.artists ?? []).map((a) => [a.name, a])), [data]);
  const stages = useMemo(() => new Map((data?.stages ?? []).map((s) => [s.id, s.name])), [data]);
  const deck = useMemo(() => (data?.sets ?? []).filter((s) => s.day === day), [data, day]);
  useEffect(() => setIdx(0), [day]);
  const card: SetT | undefined = deck[idx];
  useEffect(() => { if (started && card) audio.play(card.artist); }, [idx, started]); // eslint-disable-line react-hooks/exhaustive-deps

  function act(kind: "skip" | "like" | "must") {
    if (!card) return;
    if (!started) setStarted(true);
    if (kind === "like" && !mine.get(card.id)) write(card, "like");
    if (kind === "must") {
      const other = deck.find((x) => x.id !== card.id && mine.get(x.id) === "must_see");
      if (!other || confirm(t("mustSeeReplace", { artist: other.artist }))) write(card, "must_see");
    }
    setDx(0); setDy(0); setIdx((i) => i + 1);
  }
  const a = card ? artists.get(card.artist) : undefined;
  return (
    <Shell player={false}>
      <DayTabs day={day} onChange={setDay} />
      <p className="text-center text-muted text-sm mb-2">{Math.min(idx + 1, deck.length)} / {deck.length}</p>
      {card ? (
        <div className="select-none touch-none"
          onPointerDown={(e) => { start.current = { x: e.clientX, y: e.clientY }; }}
          onPointerMove={(e) => { if (start.current) { setDx(e.clientX - start.current.x); setDy(e.clientY - start.current.y); } }}
          onPointerUp={() => { start.current = null; if (dy < -90 && Math.abs(dy) > Math.abs(dx)) act("must"); else if (dx > 90) act("like"); else if (dx < -90) act("skip"); else { setDx(0); setDy(0); } }}>
          <div className="relative rounded-3xl overflow-hidden bg-panel border border-line"
            style={{ transform: `translate(${dx}px, ${dy}px) rotate(${dx / 20}deg)`, transition: start.current ? "none" : "transform .2s" }}>
            {a?.cover_url
              ? <div className="relative h-44 sm:h-56"><img src={a.cover_url} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} className="absolute inset-0 w-full h-full object-cover" /><div className="absolute inset-0 bg-gradient-to-t from-panel to-transparent" /></div>
              : <div className="h-3" />}
            <div className="relative p-4 pt-2">
              <h2 className="text-3xl font-extrabold leading-tight break-words">{card.artist}</h2>
              <p className="text-muted">{hhmm(card.start_at)}–{hhmm(card.end_at)} · {stages.get(card.stage_id)}</p>
              <div className="flex flex-wrap gap-1 my-2">{(a?.genre_tags ?? []).map((g) => <span key={g} className="chip">{g}</span>)}{a?.energy ? <span className="chip">⚡{a.energy}/5</span> : null}</div>
              {(a?.confidence ?? 0) >= 0.4 && <p className="text-sm">{l === "th" ? a?.vibe_blurb_th : a?.vibe_blurb_en}</p>}
              <div className="flex items-center gap-3 mt-3">
                <button onClick={(e) => { e.stopPropagation(); setStarted(true); audio.play(card.artist); }} onPointerDown={(e) => e.stopPropagation()} className="btn btn-ghost">
                  {audio.loading === card.artist ? "…" : audio.playing === card.artist ? `⏸ ${t("pause")}` : `▶ ${t("tapToPlay")}`}
                </button>
                {mine.get(card.id) && <span className="text-2xl text-heart">{mine.get(card.id) === "must_see" ? "★" : "♥"}</span>}
              </div>
              {audio.playing === card.artist && audio.track && <p className="text-xs text-muted mt-1 truncate">♪ {audio.track}</p>}
            </div>
          </div>
          <div className="h-20" />
          <div className="fixed left-0 right-0 z-30 bottom-[calc(env(safe-area-inset-bottom)+4rem)] bg-bg/95 backdrop-blur border-t border-line">
            <div className="mx-auto max-w-3xl grid grid-cols-3 gap-2 p-2">
              <button className="btn btn-ghost whitespace-nowrap text-sm" onClick={() => act("skip")}>✕ {t("skip")}</button>
              <button className="btn btn-ghost whitespace-nowrap text-sm text-gold" onClick={() => act("must")}>★ {t("mustSee")}</button>
              <button className="btn btn-primary whitespace-nowrap text-sm" onClick={() => act("like")}>♥ {t("like")}</button>
            </div>
          </div>
        </div>
      ) : data ? <p className="text-center text-xl mt-10">{t("swipeDone")}</p> : <p>…</p>}
    </Shell>
  );
}
