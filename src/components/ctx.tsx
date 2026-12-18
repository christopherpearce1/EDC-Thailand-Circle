"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api, getToken, ApiError } from "@/lib/client";
import { t as tr, type Dict, type Locale } from "@/i18n/dict";

/* ---------- locale ---------- */
const LocaleCtx = createContext<Locale>("en");
export const useLocale = () => useContext(LocaleCtx);
export function useT() {
  const l = useLocale();
  return useCallback((k: keyof Dict, v?: Record<string, string | number>) => tr(l, k, v), [l]);
}

/* ---------- me ---------- */
export interface MeData {
  me: { id: string; circle_id: string; nickname: string; avatar_color: string; is_admin: boolean; phone: string | null; phone_in_pdf: boolean; solo_ok: Record<string, boolean>; has_pin: boolean };
  circle: { id: string; name: string; invite_code: string; meetup_spots: Record<string, { place: string; time: string; note?: string }>; lost_protocol_en: string; lost_protocol_th: string };
  members: { id: string; nickname: string; avatar_color: string; is_admin: boolean }[];
}
const MeCtx = createContext<{ data: MeData | null; reload: () => void }>({ data: null, reload: () => {} });
export const useMe = () => useContext(MeCtx);

/* ---------- audio ---------- */
interface AudioState {
  playing: string | null; paused: boolean; track: string | null; similar: string | null; loading: string | null; muted: boolean;
  play: (artist: string, fromQueue?: boolean) => void; toggle: () => void; stop: () => void; setMuted: (m: boolean) => void; prefetch: (artists: string[]) => void;
  prime: (rows: { name: string; preview_url: string | null; preview_track: string | null }[]) => void;
  /** Playlist: plays clips back to back, skipping acts with no clip. */
  queue: { title: string; items: string[]; index: number } | null;
  playList: (title: string, artists: string[], startAt?: number) => void; next: () => void; prev: () => void;
}
const AudioCtx = createContext<AudioState>({ playing: null, paused: false, track: null, similar: null, loading: null, muted: false, play: () => {}, toggle: () => {}, stop: () => {}, setMuted: () => {}, prefetch: () => {}, prime: () => {}, queue: null, playList: () => {}, next: () => {}, prev: () => {} });
export const useAudio = () => useContext(AudioCtx);
type Preview = { url: string | null; track: string | null; exp: number; similar?: string | null };

export function Providers({ locale, children, needMember = false }: { locale: Locale; children: React.ReactNode; needMember?: boolean }) {
  const [me, setMe] = useState<MeData | null>(null);
  const router = useRouter();
  const path = usePathname();
  useEffect(() => { document.documentElement.lang = locale; localStorage.setItem("edc_locale", locale); }, [locale]);
  const reload = useCallback(() => {
    if (!getToken()) { if (needMember) router.replace(`/${locale}`); return; }
    api<MeData>("/api/me").then(setMe).catch((e: ApiError) => { if (e.status === 401 && needMember) { localStorage.removeItem("edc_token"); router.replace(`/${locale}`); } });
  }, [locale, needMember, router]);
  useEffect(() => { reload(); }, [reload, path]);

  const audio = useRef<HTMLAudioElement | null>(null);
  const cache = useRef(new Map<string, Preview | Promise<Preview>>());
  const current = useRef<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [loading, setLoading] = useState<string | null>(null);
  const [track, setTrack] = useState<string | null>(null);
  const [similar, setSimilar] = useState<string | null>(null);
  const [muted, setMutedState] = useState(false);
  const [queue, setQueue] = useState<{ title: string; items: string[]; index: number } | null>(null);
  const queueRef = useRef<typeof queue>(null);
  const advance = useRef<(dir: 1 | -1) => void>(() => {});
  useEffect(() => { setMutedState(localStorage.getItem("edc_muted") === "1"); }, []);

  const getEl = () => {
    if (!audio.current) {
      const a = new Audio(); a.preload = "auto";
      a.onended = () => { if (queueRef.current) advance.current(1); else setPaused(true); };
      a.onpause = () => setPaused(true);
      a.onplay = () => setPaused(false);
      audio.current = a;
    }
    return audio.current;
  };
  const fresh = (p: Preview | Promise<Preview> | undefined): p is Preview => !!p && !(p instanceof Promise) && (p.exp === 0 || p.exp - Date.now() > 60_000);
  const fetchPreview = useCallback((artist: string): Promise<Preview> => {
    const c = cache.current.get(artist);
    if (fresh(c)) return Promise.resolve(c);
    if (c instanceof Promise) return c;
    const pr = api<{ preview_url: string | null; preview_track?: string; similar_to?: string }>(`/api/preview?artist=${encodeURIComponent(artist)}`)
      .then((r) => { const v: Preview = { url: r.preview_url, track: r.preview_track ?? null, similar: r.similar_to ?? null, exp: Number(r.preview_url?.match(/exp=(\d+)/)?.[1] ?? 0) * 1000 }; cache.current.set(artist, v); return v; })
      .catch(() => { cache.current.delete(artist); return { url: null, track: null, exp: 0 }; });
    cache.current.set(artist, pr);
    return pr;
  }, []);
  const prime = useCallback((rows: { name: string; preview_url: string | null; preview_track: string | null }[]) => {
    for (const r of rows) {
      if (!r.preview_url || fresh(cache.current.get(r.name))) continue;
      const v: Preview = { url: r.preview_url, track: r.preview_track, exp: Number(r.preview_url.match(/exp=(\d+)/)?.[1] ?? 0) * 1000 };
      if (fresh(v)) cache.current.set(r.name, v);
    }
  }, []);
  const prefetch = useCallback((artists: string[]) => { for (const a of artists) fetchPreview(a); }, [fetchPreview]);

  const stop = useCallback(() => { audio.current?.pause(); current.current = null; queueRef.current = null; setQueue(null); setPlaying(null); setPaused(false); }, []);
  const toggle = useCallback(() => {
    const a = audio.current; if (!a || !current.current) return;
    if (a.paused) a.play().catch(() => {}); else a.pause();
  }, []);
  const play = useCallback((artist: string, fromQueue = false) => {
    const a = getEl();
    if (!fromQueue && queueRef.current) { queueRef.current = null; setQueue(null); } // tapping a single act leaves the playlist
    if (current.current === artist && !fromQueue) { toggle(); return; }
    current.current = artist; setPlaying(artist); setTrack(null); setSimilar(null);
    const start = (v: Preview) => {
      if (current.current !== artist) return;
      setLoading(null);
      if (!v.url) { setTrack(null); if (queueRef.current) { advance.current(1); return; } setPaused(true); return; }
      a.src = v.url; setTrack(v.track); setSimilar(v.similar ?? null);
      a.play().catch(() => setPaused(true));
    };
    const c = cache.current.get(artist);
    // Cached: start synchronously inside the tap/swipe so mobile browsers allow sound.
    if (fresh(c)) { start(c); return; }
    a.pause();
    setLoading(artist);
    fetchPreview(artist).then(start);
  }, [fetchPreview, toggle]);
  const goTo = useCallback((index: number, dir: 1 | -1) => {
    const q = queueRef.current; if (!q) return;
    // Skip acts already known to have no clip (bounded so an all-empty list stops).
    let i = index;
    for (let n = 0; n < q.items.length && i >= 0 && i < q.items.length; n++, i += dir) {
      const c = cache.current.get(q.items[i]);
      if (!(fresh(c) && !c.url)) break;
    }
    if (i < 0 || i >= q.items.length) { stop(); return; }
    const nq = { ...q, index: i }; queueRef.current = nq; setQueue(nq);
    prefetch(q.items.slice(i + 1, i + 4));
    play(q.items[i], true);
  }, [play, prefetch, stop]);
  advance.current = (dir) => { const q = queueRef.current; if (q) goTo(q.index + dir, dir); };
  const playList = useCallback((title: string, artists: string[], startAt = 0) => {
    const items = [...new Set(artists)];
    if (!items.length) return;
    queueRef.current = { title, items, index: startAt }; setQueue(queueRef.current);
    current.current = null;
    goTo(startAt, 1);
  }, [goTo]);
  const next = useCallback(() => advance.current(1), []);
  const prev = useCallback(() => advance.current(-1), []);
  const setMuted = useCallback((m: boolean) => { setMutedState(m); localStorage.setItem("edc_muted", m ? "1" : "0"); if (m) audio.current?.pause(); }, []);

  return (
    <LocaleCtx.Provider value={locale}>
      <MeCtx.Provider value={{ data: me, reload }}>
        <AudioCtx.Provider value={{ playing, paused, track, similar, loading, muted, play, toggle, stop, setMuted, prefetch, prime, queue, playList, next, prev }}>{children}</AudioCtx.Provider>
      </MeCtx.Provider>
    </LocaleCtx.Provider>
  );
}
