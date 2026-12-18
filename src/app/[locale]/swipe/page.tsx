"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Shell, DayTabs } from "@/components/Shell";
import { Icon } from "@/components/Icon";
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
  useEffect(() => { setIdx(0); }, [day]);
  useEffect(() => { if (data) audio.prime(data.artists); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  // Fetch the next few clips ahead of time so the next card starts instantly.
  useEffect(() => { audio.prefetch(deck.slice(idx, idx + 4).map((s) => s.artist)); }, [deck, idx]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => audio.stop(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const card: SetT | undefined = deck[idx];
  const soundOn = started && !audio.muted;

  function begin() { setStarted(true); if (card) audio.play(card.artist); }
  function act(kind: "skip" | "like" | "must") {
    if (!card) return;
    if (kind === "like" && !mine.get(card.id)) write(card, "like");
    if (kind === "must") {
      const other = deck.find((x) => x.id !== card.id && mine.get(x.id) === "must_see");
      if (other && !confirm(t("mustSeeReplace", { artist: other.artist }))) { setDx(0); setDy(0); return; }
      write(card, "must_see");
    }
    setDx(0); setDy(0);
    const next = deck[idx + 1];
    // Start the next clip inside this tap/swipe so phones allow the sound.
    if (next && (soundOn || !started) && !audio.muted) { setStarted(true); audio.play(next.artist); } else audio.stop();
    setIdx((i) => i + 1);
  }
  const playingThis = card && audio.playing === card.artist && !audio.paused;
  const a = card ? artists.get(card.artist) : undefined;
  return (
    <Shell player={false}>
      <DayTabs day={day} onChange={setDay} />
      <div className="flex items-center justify-between mb-2">
        <span className="text-muted text-sm">{Math.min(idx + 1, deck.length)} / {deck.length}</span>
        <button onClick={() => { const m = !audio.muted; audio.setMuted(m); if (!m && card) { setStarted(true); audio.play(card.artist); } }} className="chip !py-2 !px-3 text-sm"><span className="inline-flex items-center gap-1.5"><Icon name={audio.muted ? "mute" : "sound"} size={18} />{audio.muted ? t("soundOff") : t("soundOn")}</span></button>
      </div>
      {card ? (
        <div className="select-none touch-none"
          onPointerDown={(e) => { start.current = { x: e.clientX, y: e.clientY }; }}
          onPointerMove={(e) => { if (start.current) { setDx(e.clientX - start.current.x); setDy(e.clientY - start.current.y); } }}
          onPointerUp={() => {
            start.current = null;
            if (dy < -90 && Math.abs(dy) > Math.abs(dx)) act("must");
            else if (dx > 90) act("like");
            else if (dx < -90) act("skip");
            else {
              // A tap (not a swipe) plays / pauses.
              if (Math.abs(dx) < 10 && Math.abs(dy) < 10) { if (!started || audio.playing !== card.artist) begin(); else audio.toggle(); }
              setDx(0); setDy(0);
            }
          }}>
          <div className="relative rounded-3xl overflow-hidden bg-panel border border-line"
            style={{ transform: `translate(${dx}px, ${dy}px) rotate(${dx / 20}deg)`, transition: start.current ? "none" : "transform .2s" }}>
            <div className="relative h-44 sm:h-56 bg-gradient-to-br from-purple/50 to-panel">
              {a?.cover_url && <img src={a.cover_url} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} className="absolute inset-0 w-full h-full object-cover" />}
              <div className="absolute inset-0 bg-gradient-to-t from-panel to-transparent" />
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="w-20 h-20 rounded-full bg-black/55 backdrop-blur flex items-center justify-center text-4xl font-bold border-2 border-white/80">
                  <Icon name={audio.loading === card.artist ? "spinner" : playingThis ? "pause" : "play"} size={40} />
                </span>
              </div>
              {!started && !audio.muted && (
                <div className="absolute bottom-3 left-0 right-0 text-center text-sm font-bold">{t("tapCardToStart")}</div>
              )}
            </div>
            <div className="relative p-4 pt-2">
              <h2 className="text-3xl font-extrabold leading-tight break-words">{card.artist}</h2>
              <p className="text-muted">{hhmm(card.start_at)}–{hhmm(card.end_at)} · {stages.get(card.stage_id)}</p>
              <div className="flex flex-wrap gap-1 my-2">{(a?.genre_tags ?? []).map((g) => <span key={g} className="chip">{g}</span>)}{a?.energy ? <span className="chip">⚡{a.energy}/5</span> : null}
                {mine.get(card.id) && <span className="chip !text-heart"><Icon name={mine.get(card.id) === "must_see" ? "starFill" : "heartFill"} size={14} /></span>}</div>
              {(a?.confidence ?? 0) >= 0.4 && <p className="text-sm">{l === "th" ? a?.vibe_blurb_th : a?.vibe_blurb_en}</p>}
              <p className="text-xs text-muted mt-2 truncate">{audio.playing === card.artist ? (audio.loading === card.artist ? "…" : audio.track ? (audio.similar ? `${t("soundsLike")} ${audio.similar} ♪ ${audio.track}` : `♪ ${audio.track}`) : t("noPreview")) : t("tapToPlay")}</p>
            </div>
          </div>
          <div className="h-20" />
          <div className="fixed left-0 right-0 z-30 bottom-[calc(env(safe-area-inset-bottom)+4rem)] bg-bg/95 backdrop-blur border-t border-line">
            <div className="mx-auto max-w-3xl grid grid-cols-3 gap-2 p-2">
              <button className="btn btn-ghost whitespace-nowrap text-sm" onClick={() => act("skip")}><Icon name="close" size={18} />{t("skip")}</button>
              <button className="btn btn-ghost whitespace-nowrap text-sm text-gold" onClick={() => act("must")}><Icon name="starFill" size={18} />{t("mustSee")}</button>
              <button className="btn btn-primary whitespace-nowrap text-sm" onClick={() => act("like")}><Icon name="heartFill" size={18} />{t("like")}</button>
            </div>
          </div>
        </div>
      ) : data ? <p className="text-center text-xl mt-10">{t("swipeDone")}</p> : <p>…</p>}
    </Shell>
  );
}
