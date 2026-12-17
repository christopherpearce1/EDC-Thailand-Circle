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
interface AudioState { playing: string | null; track: string | null; loading: string | null; play: (artist: string) => void; stop: () => void }
const AudioCtx = createContext<AudioState>({ playing: null, track: null, loading: null, play: () => {}, stop: () => {} });
export const useAudio = () => useContext(AudioCtx);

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
  const [playing, setPlaying] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [track, setTrack] = useState<string | null>(null);
  const stop = useCallback(() => { audio.current?.pause(); setPlaying(null); }, []);
  const play = useCallback(async (artist: string) => {
    if (playing === artist) { stop(); return; }
    audio.current ??= new Audio();
    const a = audio.current;
    a.pause();
    // iOS: start playback synchronously inside the tap, then swap the source.
    a.src = "data:audio/mp3;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAAAAAA//tQAAAAAAAAAAAAAAAAAAAAAAAASW5mbwAAAA8AAAACAAABIADAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDV1dXV1dXV1dXV1dXV1dXV1dXV1dXV1dXV6urq6urq6urq6urq6urq6urq6urq6urq6v////////////////////////////////8AAAAATGF2YzU4LjEzAAAAAAAAAAAAAAAAJAAAAAAAAAAAASDs90hvAAAAAAAAAAAAAAAAAAAA//tQZAAP8AAAaQAAAAgAAA0gAAABAAABpAAAACAAADSAAAAETEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV";
    a.play().catch(() => {});
    setLoading(artist);
    try {
      const r = await api<{ preview_url: string | null; preview_track?: string }>(`/api/preview?artist=${encodeURIComponent(artist)}`);
      if (!r.preview_url) { setLoading(null); setTrack(null); setPlaying(null); return; }
      a.src = r.preview_url;
      a.onended = () => setPlaying(null);
      await a.play();
      setPlaying(artist); setTrack(r.preview_track ?? null);
    } catch { setPlaying(null); }
    setLoading(null);
  }, [playing, stop]);

  return (
    <LocaleCtx.Provider value={locale}>
      <MeCtx.Provider value={{ data: me, reload }}>
        <AudioCtx.Provider value={{ playing, track, loading, play, stop }}>{children}</AudioCtx.Provider>
      </MeCtx.Provider>
    </LocaleCtx.Provider>
  );
}
