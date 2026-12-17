"use client";
import { useState } from "react";
import { Shell } from "@/components/Shell";
import { Icon } from "@/components/Icon";
import { useLocale, useMe, useT } from "@/components/ctx";
import { getToken, usePoll } from "@/lib/client";
import type { PlansData } from "@/lib/planView";

function StaleRow({ day }: { day: "fri" | "sat" | "sun" }) {
  const t = useT(); const l = useLocale(); const { data: me } = useMe();
  const { data } = usePoll<PlansData>(me ? `/api/plans?day=${day}` : null, 30000);
  if (!data?.stale) return null;
  return <div className="bg-heart rounded-xl p-3 text-sm font-bold">⚠️ {t(day)}: {t("staleBanner")}<div className="font-normal text-xs mt-1">{l === "th" ? data.myPlan?.diff_summary_th : data.myPlan?.diff_summary_en}</div></div>;
}

export default function Pdf() {
  const t = useT(); const l = useLocale();
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [busy, setBusy] = useState<string | null>(null); const [err, setErr] = useState("");
  async function download(day: string) {
    setBusy(day); setErr("");
    try {
      const r = await fetch(`/api/pdf?day=${day}&theme=${theme}&locale=${l}`, { headers: { "x-device-token": getToken() ?? "" } });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `HTTP ${r.status}`);
      const blob = await r.blob();
      const name = decodeURIComponent((r.headers.get("content-disposition") ?? "").match(/filename\*=UTF-8''([^;]+)/)?.[1] ?? `EDC-Circle-${day}.pdf`);
      const file = new File([blob], name, { type: "application/pdf" });
      // iOS: the share sheet offers "Save to Files"; elsewhere a normal download.
      if (/iPhone|iPad|iPod/.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] }).catch(() => {});
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
    } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  }
  return (
    <Shell banner={false}>
      <div className="bg-yellow text-bg rounded-2xl p-4 mb-4 font-extrabold text-lg">📵 {t("noSignal")}</div>
      <div className="space-y-2 mb-4">{(["fri", "sat", "sun"] as const).map((d) => <StaleRow key={d} day={d} />)}</div>
      <div className="flex gap-2 mb-4">
        {(["dark", "light"] as const).map((th) => <button key={th} onClick={() => setTheme(th)} className={`btn flex-1 ${theme === th ? "btn-primary" : "btn-ghost"}`}>{t(th)}</button>)}
      </div>
      <div className="grid gap-3">
        <button onClick={() => download("all")} disabled={!!busy} className="btn btn-yellow text-lg !min-h-16">{busy === "all" ? <Icon name="spinner" /> : <><Icon name="download" />{t("downloadAll")}</>}</button>
        {(["fri", "sat", "sun"] as const).map((d) => (
          <button key={d} onClick={() => download(d)} disabled={!!busy} className="btn btn-ghost">{busy === d ? <Icon name="spinner" /> : <><Icon name="download" />{t("downloadDay", { day: t(d) })}</>}</button>
        ))}
      </div>
      {err && <p className="text-heart mt-3">{err}</p>}
    </Shell>
  );
}
