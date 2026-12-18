"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { getToken } from "@/lib/client";
import { useAudio, useLocale, useMe, useT } from "./ctx";
import type { Dict } from "@/i18n/dict";
import { Icon } from "./Icon";

const NAV: { href: string; key: keyof Dict; icon: string }[] = [
  { href: "lineup", key: "lineup", icon: "list" },
  { href: "swipe", key: "swipe", icon: "swipe" },
  { href: "plans", key: "plans", icon: "plans" },
  { href: "group", key: "group", icon: "group" },
  { href: "pdf", key: "pdf", icon: "download" },
];

export function Shell({ children, banner = true, player = true }: { children: React.ReactNode; banner?: boolean; player?: boolean }) {
  const l = useLocale(); const t = useT(); const path = usePathname(); const { data } = useMe();
  const { playing, paused, track, similar, loading, toggle, stop, queue, next, prev } = useAudio();
  const router = useRouter();
  useEffect(() => { if (!getToken()) router.replace(`/${l}`); }, [l, router]);
  const other = l === "en" ? "th" : "en";
  const switchPath = path.replace(/^\/(en|th)/, `/${other}`) + (typeof window !== "undefined" ? location.search : "");
  return (
    <div className="mx-auto max-w-3xl safe-b">
      <header className="sticky top-0 z-30 bg-bg/90 backdrop-blur border-b border-line px-4 pt-[env(safe-area-inset-top)]">
        <div className="flex items-center justify-between h-14 gap-2">
          <Link href={`/${l}/lineup`} className="font-extrabold text-lg tracking-tight shrink-0"><span className="text-yellow">EDC</span> <span className="neon">Circle</span></Link>
          <div className="text-xs text-muted truncate flex-1 min-w-0 text-center">{data?.circle.name}</div>
          <div className="flex items-center gap-1 shrink-0">
            {data?.me.is_admin && <Link href={`/${l}/admin`} className="chip">{t("admin")}</Link>}
            <Link href={`/${l}/settings`} className="chip !p-1.5 inline-flex" aria-label="settings"><Icon name="gear" size={18} /></Link>
            <a href={switchPath} className="chip font-bold">{other.toUpperCase()}</a>
          </div>
        </div>
        {banner && <Link href={`/${l}/pdf`} className="block text-center text-xs font-semibold bg-yellow text-bg rounded-lg py-1.5 px-2 mb-2 leading-snug">📵 {t("noSignalShort")} ›</Link>}
      </header>
      <main className="px-3 pt-3">{children}</main>
      {playing && player && (
        <div className="fixed left-0 right-0 bottom-[calc(env(safe-area-inset-bottom)+4rem)] z-40 mx-auto max-w-3xl px-3 pb-1">
          <div className="flex items-center gap-2 bg-purple rounded-2xl pl-1 pr-2 py-1 shadow-lg shadow-purple/40">
            <button onClick={toggle} className="tap w-12 h-12 rounded-full bg-white text-bg text-xl font-bold flex items-center justify-center" aria-label={paused ? "play" : "pause"}>
              <Icon name={loading === playing ? "spinner" : paused ? "play" : "pause"} size={24} />
            </button>
            {queue && <button onClick={prev} disabled={queue.index === 0} className="tap opacity-90 disabled:opacity-30" aria-label="previous"><Icon name="prev" size={22} /></button>}
            <button onClick={toggle} className="flex-1 min-w-0 text-left text-sm"><b className="block truncate">{playing}</b><span className="block truncate text-xs opacity-80">{queue ? `${queue.title} · ${queue.index + 1}/${queue.items.length} · ` : ""}{similar ? `${t("soundsLike")} ${similar}: ` : ""}{track ?? (loading ? t("loadingClip") : t("noClip"))}</span></button>
            {playing && !loading && (similar || !track) && <a href={`https://soundcloud.com/search?q=${encodeURIComponent(playing.replace(/\s*\([^)]*\)\s*$/, ""))}`} target="_blank" rel="noopener noreferrer" className="chip !py-1 !px-2 text-[11px] whitespace-nowrap">SoundCloud ↗</a>}
            {queue && <button onClick={next} className="tap opacity-90" aria-label="next"><Icon name="next" size={22} /></button>}
            <button onClick={stop} className="tap text-lg opacity-80" aria-label="close"><Icon name="close" size={20} /></button>
          </div>
        </div>
      )}
      <nav className="fixed bottom-0 left-0 right-0 z-40 bg-panel border-t border-line nav-safe">
        <div className="mx-auto max-w-3xl grid grid-cols-5">
          {NAV.map((n) => {
            const active = path.includes(`/${n.href}`);
            return (
              <Link key={n.href} href={`/${l}/${n.href}`} className={`tap flex flex-col items-center justify-center py-2 text-xs ${active ? "text-yellow" : "text-muted"}`}>
                <Icon name={n.icon} size={24} /><span className="mt-0.5">{t(n.key)}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export function Avatar({ name, color, ring, size = 24 }: { name: string; color: string; ring?: boolean; size?: number }) {
  return (
    <span title={name} className={`inline-flex items-center justify-center rounded-full font-bold text-bg shrink-0 ${ring ? "ring-2 ring-gold" : "ring-2 ring-bg"}`}
      style={{ background: color, width: size, height: size, fontSize: size * 0.45 }}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function DayTabs({ day, onChange }: { day: string; onChange: (d: "fri" | "sat" | "sun") => void }) {
  const t = useT();
  return (
    <div className="grid grid-cols-3 gap-2 mb-3">
      {(["fri", "sat", "sun"] as const).map((d) => (
        <button key={d} onClick={() => onChange(d)} className={`btn ${d === day ? "btn-primary" : "btn-ghost"}`}>{t(d)}</button>
      ))}
    </div>
  );
}
