"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, getToken, setToken } from "@/lib/client";
import { useLocale, useT } from "@/components/ctx";

export default function Home() {
  const l = useLocale(); const t = useT(); const router = useRouter();
  const [name, setName] = useState(""); const [nick, setNick] = useState(""); const [pin, setPin] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    if (getToken()) { router.replace(`/${l}/lineup`); return; }
    // Not signed in on this device: go straight to the group's profile picker.
    const saved = localStorage.getItem("edc_invite");
    if (saved) { router.replace(`/${l}/join/${saved}`); return; }
    api<{ code: string | null }>("/api/profiles").then((r) => { if (r.code) router.replace(`/${l}/join/${r.code}`); else setChecking(false); }).catch(() => setChecking(false));
  }, [l, router]);
  if (checking) return <div className="mx-auto max-w-md px-5 pt-24 text-center text-muted">…</div>;
  async function create(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    try {
      const r = await api<{ token: string }>("/api/circles", { method: "POST", json: { name, nickname: nick, pin: pin || undefined } });
      setToken(r.token); router.replace(`/${l}/settings?new=1`);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <div className="mx-auto max-w-md px-5 pt-[calc(env(safe-area-inset-top)+3rem)] pb-10">
      <div className="flex justify-end"><a className="chip font-bold" href={`/${l === "en" ? "th" : "en"}`}>{l === "en" ? "TH" : "EN"}</a></div>
      <h1 className="text-5xl font-extrabold leading-tight"><span className="text-yellow">EDC</span><br /><span className="neon">Circle</span></h1>
      <p className="text-muted mt-2 mb-8">{t("tagline")}</p>
      <form onSubmit={create} className="space-y-3 bg-panel p-4 rounded-2xl border border-line">
        <h2 className="font-bold text-lg">{t("createCircle")}</h2>
        <input placeholder={t("circleName")} value={name} onChange={(e) => setName(e.target.value)} required />
        <input placeholder={t("yourNickname")} value={nick} onChange={(e) => setNick(e.target.value)} required />
        <input placeholder={t("pinOptional")} inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
        {err && <p className="text-heart text-sm">{err}</p>}
        <button disabled={busy} className="btn btn-primary w-full">{t("create")}</button>
      </form>
    </div>
  );
}
