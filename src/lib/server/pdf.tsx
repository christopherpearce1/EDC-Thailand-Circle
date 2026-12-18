import "server-only";
import path from "path";
import { Document, Font, Image, Page, Text, View, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import { DAY_DATE, hhmm, type Day } from "../days";
import { aloneStretches, whereAt, type MemberPlan } from "../friends";
import type { PlanVersionRow } from "./view";
import type { Locale } from "@/i18n/dict";

const FONT_DIR = path.join(process.cwd(), "src/fonts");
let fontsReady = false;
function fonts() {
  if (fontsReady) return;
  Font.register({ family: "NotoSans", fonts: [{ src: path.join(FONT_DIR, "NotoSans-Regular.ttf") }, { src: path.join(FONT_DIR, "NotoSans-Bold.ttf"), fontWeight: 700 }] });
  Font.register({ family: "NotoSansThai", fonts: [{ src: path.join(FONT_DIR, "NotoSansThai-Regular.ttf") }, { src: path.join(FONT_DIR, "NotoSansThai-Bold.ttf"), fontWeight: 700 }] });
  const seg = new Intl.Segmenter("th", { granularity: "word" });
  // Thai has no spaces: split into words so lines can wrap; never hyphenate other words.
  Font.registerHyphenationCallback((w) => (/[\u0E00-\u0E7F]/.test(w) ? [...seg.segment(w)].map((s) => s.segment) : [w]));
  fontsReady = true;
}

export interface PdfDay {
  day: Day; plan: PlanVersionRow; memberPlans: MemberPlan[]; open: number; close: number;
  splits: { at: number; groups: { stage: string; who: string[] }[] }[];
  mustSeeBy: Record<string, string[]>;
  votes?: Record<string, number>; alts?: Record<string, { set_id: string; votes: number }[]>;
}
export interface PdfInput {
  locale: Locale; theme: "dark" | "light"; me: { id: string; nickname: string };
  circleName: string; days: PdfDay[];
  sets: Record<string, { artist: string; stage_id: string; start_at: string; end_at: string }>;
  stages: { id: string; name: string }[]; walk: Record<string, Record<string, number>>; walkEstimated: boolean;
  meetups: Record<string, { place: string; time: string; note?: string }>;
  lost: string; pois: { type: string; label: string; near_stage_id: string | null; note: string | null }[];
  phones: { nickname: string; phone: string }[]; generatedAt: Date;
}

const L = {
  en: { day: { fri: "FRIDAY", sat: "SATURDAY", sun: "SUNDAY" }, plan: "Plan", walk: "Walk to", min: "min", brk: "BREAK", partial: "partial", must: "MUST-SEE", leave: "Leave", toCatch: "to catch", meet: "Meet-up", friends: "Where your friends are", splits: "Split & regroup", walkT: "Walk times (min)", safety: "Safety", lostT: "If you get lost", poi: "Medical, water & lockers", phones: "Friends' phones", gen: "Generated", footer: "Set times may change; check stage screens.", alone: "alone", est: "estimated", none: "Not set yet", version: "v", votes: "votes", or: "OR", map: "Festival map", mapNote: "Zoom in on this page. Neon Garden isn't on the official map yet (we assume it's by Pixel Forest)." },
  th: { day: { fri: "วันศุกร์", sat: "วันเสาร์", sun: "วันอาทิตย์" }, plan: "แผน", walk: "เดินไป", min: "นาที", brk: "พัก", partial: "บางส่วน", must: "ต้องดู", leave: "ออกจาก", toCatch: "เพื่อไปทัน", meet: "จุดนัดพบ", friends: "เพื่อนอยู่ที่ไหน", splits: "จุดแยกและรวมกลุ่ม", walkT: "เวลาเดิน (นาที)", safety: "ความปลอดภัย", lostT: "ถ้าพลัดหลง", poi: "ปฐมพยาบาล น้ำ และล็อกเกอร์", phones: "เบอร์เพื่อน", gen: "สร้างเมื่อ", footer: "เวลาอาจเปลี่ยน โปรดดูจอที่เวที", alone: "คนเดียว", est: "ค่าประมาณ", none: "ยังไม่ได้ตั้ง", version: "v", votes: "โหวต", or: "หรือ", map: "แผนที่งาน", mapNote: "ซูมเข้าดูได้ แผนที่ทางการยังไม่มี Neon Garden (คาดว่าอยู่แถว Pixel Forest)" },
};

const abbr = (name: string) => { const w = name.split(/\s+/); return (w.length === 1 ? name.slice(0, 2) : w.map((x) => x[0]).join("")).toUpperCase().slice(0, 3); };
const sameT = (a?: string, b?: string) => !!a && !!b && Date.parse(a) === Date.parse(b);

export async function renderPlanPdf(inp: PdfInput): Promise<Buffer> {
  fonts();
  const tx = L[inp.locale];
  const dark = inp.theme === "dark";
  const C = { bg: dark ? "#000000" : "#ffffff", fg: dark ? "#ffffff" : "#000000", muted: dark ? "#b8b0d0" : "#555555", panel: dark ? "#16121f" : "#f1eef8", purple: "#7b2cff", yellow: dark ? "#ffe500" : "#7a5c00", gold: dark ? "#ffc400" : "#a06a00", red: "#ff3d5a" };
  const st = StyleSheet.create({
    page: { backgroundColor: C.bg, color: C.fg, padding: 16, paddingBottom: 40, fontFamily: ["NotoSans", "NotoSansThai"], fontSize: 12 },
    h1: { fontSize: 22, fontWeight: 700 }, h2: { fontSize: 15, fontWeight: 700, marginTop: 12, marginBottom: 4, color: C.yellow },
    muted: { color: C.muted, fontSize: 10 }, row: { flexDirection: "row" },
    item: { backgroundColor: C.panel, borderRadius: 6, padding: 6, marginBottom: 4 },
    must: { borderWidth: 2, borderColor: C.gold },
    footer: { position: "absolute", bottom: 10, left: 16, right: 16, fontSize: 8, color: C.muted },
    cell: { fontSize: 8, paddingVertical: 1, paddingHorizontal: 1, textAlign: "center" },
  });
  const stageName = new Map(inp.stages.map((s) => [s.id, s.name]));
  const stageAbbr = new Map(inp.stages.map((s) => [s.id, abbr(s.name)]));
  const gen = `${tx.gen} ${inp.generatedAt.toLocaleString(inp.locale === "th" ? "th-TH" : "en-GB", { timeZone: "Asia/Bangkok", dateStyle: "medium", timeStyle: "short" })}`;
  const Footer = ({ v }: { v?: number }) => <Text style={st.footer} fixed>{gen}{v ? ` · ${tx.version}${v}` : ""} · {tx.footer}</Text>;
  const size: [number, number] = [360, 780];

  const pages = inp.days.flatMap((d) => {
    const p = d.plan;
    const label = inp.locale === "th" ? p.label_th || p.label_en : p.label_en;
    const leaves = new Map((p.notices as { kind: string; setId?: string; at?: string; forSetId?: string | null; to: string }[]).filter((n) => n.kind === "leave_early").map((n) => [n.setId!, n]));
    const friends = d.memberPlans;
    const alone = aloneStretches(friends, d.open, d.close);
    const blocks: number[] = []; for (let m = d.open; m < d.close; m += 15) blocks.push(m);
    const meet = inp.meetups[d.day];
    return [
      <Page key={d.day + "a"} size={size} style={st.page} wrap>
        <Text style={{ ...st.muted, fontSize: 11 }}>EDC THAILAND 2026 · {inp.circleName}</Text>
        <Text style={st.h1}>{tx.day[d.day]} {DAY_DATE[d.day].slice(8)}/12</Text>
        <Text style={{ fontSize: 14, color: C.yellow, fontWeight: 700 }}>{inp.me.nickname} · {tx.plan}: {label}</Text>
        <Text style={{ ...st.muted, marginBottom: 8 }}>{tx.version}{p.version}</Text>
        {p.items.map((i, k) => {
          if (i.type === "set") {
            const s = inp.sets[i.set_id!]; const ms = d.mustSeeBy[i.set_id!] ?? [];
            const partial = s && (!sameT(i.arrive, s.start_at) || !sameT(i.leave, s.end_at));
            const le = leaves.get(i.set_id!);
            return (
              <View key={k} style={[st.item, ms.length ? st.must : {}]} wrap={false}>
                <View style={[st.row, { justifyContent: "space-between" }]}>
                  <Text style={{ fontSize: 14, fontWeight: 700, maxWidth: 220 }}>{s?.artist}</Text>
                  <Text style={{ fontSize: 14, fontWeight: 700 }}>{hhmm(i.arrive!)}–{hhmm(i.leave!)}</Text>
                </View>
                <Text style={st.muted}>{stageName.get(i.stage_id!)}{d.votes ? ` · ${d.votes[i.set_id!] ?? 0} ${tx.votes}` : ""}{partial ? ` · ${tx.partial}` : ""}</Text>
                {(d.alts?.[i.set_id!] ?? []).map((a) => { const as = inp.sets[a.set_id]; return as ? <Text key={a.set_id} style={{ fontSize: 10, color: dark ? "#c9a5ff" : C.purple, fontWeight: 700, marginTop: 2 }}>{tx.or}: {as.artist} · {stageName.get(as.stage_id)} {hhmm(as.start_at)}–{hhmm(as.end_at)} ({a.votes} {tx.votes})</Text> : null; })}
                {ms.length > 0 && <Text style={{ color: C.gold, fontSize: 10, fontWeight: 700 }}>{tx.must}: {ms.join(", ")}</Text>}
                {le && <Text style={{ color: C.red, fontSize: 11, fontWeight: 700 }}>! {tx.leave} {s?.artist} {hhmm(le.at!)} {tx.toCatch} {inp.sets[le.forSetId ?? ""]?.artist ?? stageName.get(le.to)}</Text>}
              </View>
            );
          }
          if (i.type === "walk") return <Text key={k} style={{ fontSize: 11, marginBottom: 4, marginLeft: 6 }}>» {tx.walk} {stageName.get(i.to!)} {hhmm(i.depart!)} ({Math.round((Date.parse(i.arrive!) - Date.parse(i.depart!)) / 60000)} {tx.min})</Text>;
          return <Text key={k} style={{ fontSize: 12, marginBottom: 4, marginLeft: 6, color: C.yellow, fontWeight: 700 }}>{tx.brk} {hhmm(i.start!)}–{hhmm(i.end!)}</Text>;
        })}
        <Text style={st.h2}>{tx.meet}</Text>
        <Text style={{ fontSize: 13 }}>{meet ? `${meet.time} · ${meet.place}${meet.note ? ` (${meet.note})` : ""}` : tx.none}</Text>
        <Footer v={p.version} />
      </Page>,
      <Page key={d.day + "b"} size={size} style={st.page} wrap>
        <Text style={st.h2}>{tx.friends} · {tx.day[d.day]}</Text>
        <View style={st.row}>
          <Text style={[st.cell, { width: 34, fontWeight: 700 }]}> </Text>
          {friends.map((f) => <Text key={f.memberId} style={[st.cell, { flex: 1, fontWeight: 700, color: f.memberId === inp.me.id ? C.yellow : C.fg }]}>{f.nickname.slice(0, 4)}</Text>)}
        </View>
        {blocks.map((m) => (
          <View key={m} style={[st.row, { borderTopWidth: 0.5, borderColor: C.panel }]} wrap={false}>
            <Text style={[st.cell, { width: 34, color: C.muted }]}>{hhmm(m)}</Text>
            {friends.map((f) => {
              const w = whereAt(f.items, m);
              const lone = alone.some((a) => a.memberId === f.memberId && a.start <= m && m < a.end);
              const txt = !w ? "" : w === "walk" ? "»" : w === "break" ? tx.brk.slice(0, 3) : stageAbbr.get(w) ?? w;
              return <Text key={f.memberId} style={[st.cell, { flex: 1, backgroundColor: lone ? C.red : "transparent", color: lone ? "#fff" : C.fg }]}>{txt}</Text>;
            })}
          </View>
        ))}
        <Text style={{ ...st.muted, marginTop: 4 }}>{inp.stages.map((s) => `${stageAbbr.get(s.id)} = ${s.name}`).join(" · ")}{alone.length ? ` · red = ${tx.alone}` : ""}</Text>
        <Text style={st.h2}>{tx.splits}</Text>
        {d.splits.slice(1).map((s, i) => (
          <Text key={i} style={{ fontSize: 9, marginBottom: 2 }}>{hhmm(s.at)}  {s.groups.map((g) => `${g.stage === "walk" ? "»" : g.stage === "break" ? tx.brk : stageAbbr.get(g.stage)}: ${g.who.join(", ")}`).join(" | ")}</Text>
        ))}
        <Footer v={p.version} />
      </Page>,
    ];
  });

  const safety = (
    <Page key="safety" size={size} style={st.page} wrap>
      <Text style={st.h1}>{tx.safety}</Text>
      <Text style={st.h2}>{tx.lostT}</Text>
      <Text style={{ fontSize: 18, fontWeight: 700 }}>{inp.lost}</Text>
      {Object.entries(inp.meetups).map(([d, m]) => <Text key={d} style={{ fontSize: 13, marginTop: 4 }}>{tx.day[d as Day]}: {m.time} · {m.place}</Text>)}
      <Text style={st.h2}>{tx.poi}</Text>
      {inp.pois.length ? inp.pois.map((p, i) => <Text key={i} style={{ fontSize: 12 }}>{p.type.toUpperCase()}: {p.label}{p.near_stage_id ? ` (${stageName.get(p.near_stage_id)})` : ""}{p.note ? ` · ${p.note}` : ""}</Text>) : <Text style={st.muted}>{tx.none}</Text>}
      <Text style={st.h2}>{tx.phones}</Text>
      {inp.phones.length ? inp.phones.map((p) => <Text key={p.nickname} style={{ fontSize: 14 }}>{p.nickname}: {p.phone}</Text>) : <Text style={st.muted}>—</Text>}
      <Text style={st.h2}>{tx.walkT}{inp.walkEstimated ? ` (${tx.est})` : ""}</Text>
      <View style={st.row}><Text style={[st.cell, { width: 30 }]}> </Text>{inp.stages.map((s) => <Text key={s.id} style={[st.cell, { flex: 1, fontWeight: 700 }]}>{stageAbbr.get(s.id)}</Text>)}</View>
      {inp.stages.map((a) => (
        <View key={a.id} style={st.row}>
          <Text style={[st.cell, { width: 30, fontWeight: 700 }]}>{stageAbbr.get(a.id)}</Text>
          {inp.stages.map((b) => <Text key={b.id} style={[st.cell, { flex: 1 }]}>{a.id === b.id ? "–" : inp.walk[a.id]?.[b.id] ?? "?"}</Text>)}
        </View>
      ))}
      <Footer />
    </Page>
  );

  const map = (
    <Page key="map" size={size} style={st.page}>
      <Text style={st.h1}>{tx.map}</Text>
      <Image src={path.join(process.cwd(), "src/assets/festival-map.jpg")} style={{ width: "100%", objectFit: "contain", marginTop: 6 }} />
      <Text style={[st.muted, { marginTop: 6 }]}>{tx.mapNote}</Text>
      <Footer />
    </Page>
  );
  return renderToBuffer(<Document title={`EDC Circle – ${inp.me.nickname}`} author="EDC Circle">{pages}{map}{safety}</Document>);
}
