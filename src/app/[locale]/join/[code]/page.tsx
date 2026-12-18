"use client";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, setToken } from "@/lib/client";
import { useLocale, useT } from "@/components/ctx";

type Profile = { id: string; nickname: string; avatar_color: string; has_pin: boolean };

/** "Who's going?" profile picker, Netflix style: tap your profile, or add a new one. */
export default function Join({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const l = useLocale(); const t = useT(); const router = useRouter();
  const [info, setInfo] = useState<{ name: string; members: Profile[] } | null>(null);
  const [picked, setPicked] = useState<Profile | null>(null);
  const [adding, setAdding] = useState(false);
  const [nick, setNick] = useState(""); const [pin, setPin] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => { localStorage.setItem("edc_invite", code); api<typeof info>(`/api/join?code=${encodeURIComponent(code)}`).then(setInfo).catch((e) => setErr(e.message)); }, [code]);

  async function go(json: Record<string, unknown>, key: string) {
    setBusy(key); setErr("");
    try {
      const r = await api<{ token: string }>("/api/join", { method: "POST", json: { code, ...json } });
      setToken(r.token); router.replace(`/${l}/lineup`);
    } catch (e) { setErr((e as Error).message); setBusy(null); }
  }
  function pick(m: Profile) { if (m.has_pin) { setPicked(m); setPin(""); setErr(""); } else go({ member_id: m.id }, m.id); }

  return (
    <div className="mx-auto max-w-md px-5 pt-[calc(env(safe-area-inset-top)+2.5rem)] pb-10">
      <div className="flex justify-end"><a className="chip font-bold" href={`/${l === "en" ? "th" : "en"}/join/${code}`}>{l === "en" ? "TH" : "EN"}</a></div>
      <h1 className="text-3xl font-extrabold mb-1"><span className="text-yellow">EDC</span> <span className="neon">Circle</span></h1>
      {info && <p className="text-muted mb-6">{info.name}</p>}
      {info && !picked && !adding && <>
        <h2 className="text-2xl font-extrabold text-center mb-5">{t("whoIsThis")}</h2>
        <div className="grid grid-cols-3 gap-4">
          {info.members.map((m) => (
            <button key={m.id} onClick={() => pick(m)} disabled={!!busy} className="tap flex flex-col items-center gap-2">
              <span className="w-20 h-20 rounded-2xl flex items-center justify-center text-3xl font-extrabold text-bg shadow-lg" style={{ background: m.avatar_color }}>
                {busy === m.id ? "…" : m.nickname.slice(0, 1).toUpperCase()}
              </span>
              <span className="text-sm font-semibold truncate max-w-full">{m.nickname}{m.has_pin ? " 🔒" : ""}</span>
            </button>
          ))}
          <button onClick={() => { setAdding(true); setErr(""); }} className="tap flex flex-col items-center gap-2">
            <span className="w-20 h-20 rounded-2xl flex items-center justify-center text-4xl text-muted border-2 border-dashed border-line">+</span>
            <span className="text-sm text-muted">{t("newProfile")}</span>
          </button>
        </div>
      </>}
      {picked && (
        <form onSubmit={(e) => { e.preventDefault(); go({ member_id: picked.id, pin }, picked.id); }} className="space-y-3 bg-panel p-4 rounded-2xl border border-line">
          <h2 className="font-bold text-lg">{t("enterPinFor", { name: picked.nickname })}</h2>
          <input autoFocus placeholder="PIN" inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
          <div className="flex gap-2"><button type="button" onClick={() => setPicked(null)} className="btn btn-ghost flex-1">{t("back")}</button><button disabled={!!busy || pin.length !== 4} className="btn btn-primary flex-1">{t("join")}</button></div>
        </form>
      )}
      {adding && (
        <form onSubmit={(e) => { e.preventDefault(); go({ nickname: nick, pin: pin || undefined }, "new"); }} className="space-y-3 bg-panel p-4 rounded-2xl border border-line">
          <h2 className="font-bold text-lg">{t("newProfile")}</h2>
          <input autoFocus placeholder={t("yourNickname")} value={nick} onChange={(e) => setNick(e.target.value)} required />
          <input placeholder={t("pinOptional")} inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
          <div className="flex gap-2"><button type="button" onClick={() => setAdding(false)} className="btn btn-ghost flex-1">{t("back")}</button><button disabled={!!busy} className="btn btn-primary flex-1">{t("join")}</button></div>
        </form>
      )}
      {err && <p className="text-heart mt-3">{err}</p>}
    </div>
  );
}
