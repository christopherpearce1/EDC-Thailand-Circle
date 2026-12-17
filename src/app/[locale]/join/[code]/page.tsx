"use client";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, setToken } from "@/lib/client";
import { useLocale, useT } from "@/components/ctx";
import { Avatar } from "@/components/Shell";

export default function Join({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const l = useLocale(); const t = useT(); const router = useRouter();
  const [info, setInfo] = useState<{ name: string; members: { nickname: string; avatar_color: string }[] } | null>(null);
  const [nick, setNick] = useState(""); const [pin, setPin] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { api<typeof info>(`/api/join?code=${encodeURIComponent(code)}`).then(setInfo).catch((e) => setErr(e.message)); }, [code]);
  async function join(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    try {
      const r = await api<{ token: string }>("/api/join", { method: "POST", json: { code, nickname: nick, pin: pin || undefined } });
      setToken(r.token); router.replace(`/${l}/lineup`);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <div className="mx-auto max-w-md px-5 pt-[calc(env(safe-area-inset-top)+3rem)]">
      <div className="flex justify-end"><a className="chip font-bold" href={`/${l === "en" ? "th" : "en"}/join/${code}`}>{l === "en" ? "TH" : "EN"}</a></div>
      <h1 className="text-3xl font-extrabold mb-4"><span className="text-yellow">EDC</span> <span className="neon">Circle</span></h1>
      {info && <>
        <h2 className="text-xl font-bold">{t("joinTitle", { name: info.name })}</h2>
        <div className="flex items-center gap-1 my-3 flex-wrap text-sm text-muted">{t("alreadyIn")} {info.members.map((m) => <span key={m.nickname} className="inline-flex items-center gap-1 mr-2"><Avatar name={m.nickname} color={m.avatar_color} size={20} />{m.nickname}</span>)}</div>
        <form onSubmit={join} className="space-y-3 bg-panel p-4 rounded-2xl border border-line">
          <input placeholder={t("yourNickname")} value={nick} onChange={(e) => setNick(e.target.value)} required />
          <input placeholder={t("pinOptional")} inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
          <p className="text-xs text-muted">{t("nameTakenPin")}</p>
          <button disabled={busy} className="btn btn-primary w-full">{t("join")}</button>
        </form>
      </>}
      {err && <p className="text-heart mt-3">{err}</p>}
    </div>
  );
}
