"use client";
import { useEffect, useState } from "react";
import { Shell, Avatar } from "@/components/Shell";
import { useLocale, useMe, useT } from "@/components/ctx";
import { api } from "@/lib/client";

export default function Settings() {
  const t = useT(); const l = useLocale(); const { data, reload } = useMe();
  const [phone, setPhone] = useState(""); const [inPdf, setInPdf] = useState(false); const [pin, setPin] = useState(""); const [msg, setMsg] = useState(""); const [copied, setCopied] = useState(false);
  useEffect(() => { if (data) { setPhone(data.me.phone ?? ""); setInPdf(data.me.phone_in_pdf); } }, [data]);
  if (!data) return <Shell>…</Shell>;
  const link = `${location.origin}/${l}/join/${data.circle.invite_code}`;
  async function save() {
    try { await api("/api/me", { method: "PATCH", json: { phone, phone_in_pdf: inPdf, ...(pin ? { pin } : {}) } }); setMsg("✓"); setPin(""); reload(); } catch (e) { setMsg((e as Error).message); }
  }
  return (
    <Shell>
      <section className="bg-panel rounded-2xl p-4 border border-line mb-4">
        <h2 className="font-bold mb-2">{t("invite")}</h2>
        <div className="flex gap-2"><input readOnly className="min-w-0" value={link} onFocus={(e) => e.target.select()} />
          <button className="btn btn-primary shrink-0" onClick={async () => { if (navigator.share) await navigator.share({ url: link, title: "EDC Circle" }).catch(() => {}); else { await navigator.clipboard.writeText(link); setCopied(true); } }}>{copied ? t("copied") : t("copy")}</button></div>
        <div className="flex flex-wrap gap-2 mt-3">{data.members.map((m) => <span key={m.id} className="flex items-center gap-1 text-sm"><Avatar name={m.nickname} color={m.avatar_color} />{m.nickname}{m.id === data.me.id ? ` (${t("you")})` : ""}</span>)}</div>
      </section>
      <section className="bg-panel rounded-2xl p-4 border border-line space-y-3">
        <label className="block text-sm">{t("phone")}<input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
        <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="!w-6 !h-6" checked={inPdf} onChange={(e) => setInPdf(e.target.checked)} />{t("phoneInPdf")}</label>
        <label className="block text-sm">{t("setPin")}{data.me.has_pin ? " ✓" : ""}<input inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} placeholder="••••" /></label>
        <button className="btn btn-primary w-full" onClick={save}>{t("save")}</button>
        {msg && <p className="text-sm text-yellow">{msg}</p>}
      </section>
      <button className="btn btn-ghost w-full mt-4" onClick={() => { localStorage.removeItem("edc_token"); localStorage.setItem("edc_invite", data.circle.invite_code); location.href = `/${l}/join/${data.circle.invite_code}`; }}>{t("switchProfile")}</button>
    </Shell>
  );
}
