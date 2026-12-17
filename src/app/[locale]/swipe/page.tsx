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
    <Shell>
      <DayTabs day={day} onChange={setDay} />
      <p className="text-center text-muted text-sm mb-2">{Math.min(idx + 1, deck.length)} / {deck.length}</p>
      {card ? (
        <div className="select-none touch-none"
          onPointerDown={(e) => { start.current = { x: e.clientX, y: e.clientY }; }}
          onPointerMove={(e) => { if (start.current) { setDx(e.clientX - start.current.x); setDy(e.clientY - start.current.y); } }}
          onPointerUp={() => { start.current = null; if (dy < -90 && Math.abs(dy) > Math.abs(dx)) act("must"); else if (dx > 90) act("like"); else if (dx < -90) act("skip"); else { setDx(0); setDy(0); } }}>
          <div className="relative rounded-3xl overflow-hidden bg-panel border border-line aspect-[3/4] flex flex-col justify-end p-5"
            style={{ transform: `translate(${dx}px, ${dy}px) rotate(${dx / 20}deg)`, transition: start.current ? "none" : "transform .2s" }}>
            {a?.cover_url && <img src={a.cover_url} alt="" className="absolute inset-0 w-full h-full object-cover opacity-60" />}
            <div className="absolute inset-0 bg-gradient-to-t from-bg via-bg/40 to-transparent" />
            <div className="relative">
              <h2 className="text-3xl font-extrabold">{card.artist}</h2>
              <p className="text-muted">{hhmm(card.start_at)}–{hhmm(card.end_at)} · {stages.get(card.stage_id)}</p>
              <div className="flex flex-wrap gap-1 my-2">{(a?.genre_tags ?? []).map((g) => <span key={g} className="chip">{g}</span>)}{a?.energy ? <span className="chip">⚡{a.energy}/5</span> : null}</div>
              <p className="text-sm">{l === "th" ? a?.vibe_blurb_th : a?.vibe_blurb_en}</p>
              <button onClick={(e) => { e.stopPropagation(); setStarted(true); audio.play(card.artist); }} onPointerDown={(e) => e.stopPropagation()} className="btn btn-ghost mt-3">{audio.playing === card.artist ? "⏸" : "▶"} {!started ? t("tapToPlay") : ""}</button>
              {mine.get(card.id) && <span className="ml-2 text-heart">{mine.get(card.id) === "must_see" ? "★" : "♥"}</span>}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 mt-3">
            <button className="btn btn-ghost" onClick={() => act("skip")}>✕ {t("skip")}</button>
            <button className="btn btn-ghost text-gold" onClick={() => act("must")}>★ {t("mustSee")}</button>
            <button className="btn btn-primary" onClick={() => act("like")}>♥ {t("like")}</button>
          </div>
        </div>
      ) : data ? <p className="text-center text-xl mt-10">{t("swipeDone")}</p> : <p>…</p>}
    </Shell>
  );
}
