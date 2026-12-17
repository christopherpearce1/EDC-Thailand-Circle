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
  playing: string | null; paused: boolean; track: string | null; loading: string | null; muted: boolean;
  play: (artist: string) => void; toggle: () => void; stop: () => void; setMuted: (m: boolean) => void; prefetch: (artists: string[]) => void;
  prime: (rows: { name: string; preview_url: string | null; preview_track: string | null }[]) => void;
}
const AudioCtx = createContext<AudioState>({ playing: null, paused: false, track: null, loading: null, muted: false, play: () => {}, toggle: () => {}, stop: () => {}, setMuted: () => {}, prefetch: () => {}, prime: () => {} });
export const useAudio = () => useContext(AudioCtx);
type Preview = { url: string | null; track: string | null; exp: number };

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
  const [muted, setMutedState] = useState(false);
  useEffect(() => { setMutedState(localStorage.getItem("edc_muted") === "1"); }, []);

  const getEl = () => {
    if (!audio.current) {
      const a = new Audio(); a.preload = "auto";
      a.onended = () => { setPaused(true); };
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
    const pr = api<{ preview_url: string | null; preview_track?: string }>(`/api/preview?artist=${encodeURIComponent(artist)}`)
      .then((r) => { const v: Preview = { url: r.preview_url, track: r.preview_track ?? null, exp: Number(r.preview_url?.match(/exp=(\d+)/)?.[1] ?? 0) * 1000 }; cache.current.set(artist, v); return v; })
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

  const stop = useCallback(() => { audio.current?.pause(); current.current = null; setPlaying(null); setPaused(false); }, []);
  const toggle = useCallback(() => {
    const a = audio.current; if (!a || !current.current) return;
    if (a.paused) a.play().catch(() => {}); else a.pause();
  }, []);
  const play = useCallback((artist: string) => {
    const a = getEl();
    if (current.current === artist) { toggle(); return; }
    current.current = artist; setPlaying(artist); setTrack(null);
    const start = (v: Preview) => {
      if (current.current !== artist) return;
      setLoading(null);
      if (!v.url) { setTrack(null); setPaused(true); return; }
      a.src = v.url; setTrack(v.track);
      a.play().catch(() => setPaused(true));
    };
    const c = cache.current.get(artist);
    // Cached: start synchronously inside the tap/swipe so mobile browsers allow sound.
    if (fresh(c)) { start(c); return; }
    a.pause();
    setLoading(artist);
    fetchPreview(artist).then(start);
  }, [fetchPreview, toggle]);
  const setMuted = useCallback((m: boolean) => { setMutedState(m); localStorage.setItem("edc_muted", m ? "1" : "0"); if (m) audio.current?.pause(); }, []);

  return (
    <LocaleCtx.Provider value={locale}>
      <MeCtx.Provider value={{ data: me, reload }}>
        <AudioCtx.Provider value={{ playing, paused, track, loading, muted, play, toggle, stop, setMuted, prefetch, prime }}>{children}</AudioCtx.Provider>
      </MeCtx.Provider>
    </LocaleCtx.Provider>
  );
}
