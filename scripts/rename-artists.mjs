// Applies data/official-names.json to data/lineup.json and the database, and clears cached previews.
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
const { renames } = JSON.parse(fs.readFileSync("data/official-names.json", "utf8"));
const R = (n) => renames[n] ?? n;
const lineup = JSON.parse(fs.readFileSync("data/lineup.json", "utf8"));
for (const s of lineup.sets) { s.artist = R(s.artist); s.members = s.members.map(R); }
fs.writeFileSync("data/lineup.json", JSON.stringify(lineup, null, 2) + "\n");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_KEY;
const sb = createClient(url, key, { auth: { persistSession: false } });
const chk = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };
for (const s of lineup.sets) chk(await sb.from("sets").update({ artist: s.artist, members: s.members }).eq("id", s.id), `set ${s.id}`);
let n = 0;
for (const [from, to] of Object.entries(renames)) {
  const old = chk(await sb.from("artists").select("*").eq("name", from).maybeSingle(), `read ${from}`);
  if (!old) continue;
  const exists = chk(await sb.from("artists").select("name").eq("name", to).maybeSingle(), `read ${to}`);
  if (exists) chk(await sb.from("artists").delete().eq("name", from), `del ${from}`);
  else chk(await sb.from("artists").update({ name: to }).eq("name", from), `rename ${from}`);
  n++;
}
chk(await sb.from("artists").update({ preview_url: null, preview_track: null, preview_source: null, cover_url: null }).eq("preview_override", false), "clear previews");
console.log(`Renamed ${n} artists; updated ${lineup.sets.length} sets; cleared cached previews.`);
