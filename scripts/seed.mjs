// Loads data/lineup.json + data/walk_times.json into Supabase. Usage: node --env-file=.env.local scripts/seed.mjs
import { readFileSync } from "fs";
import { createClient } from "@supabase/supabase-js";
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const lineup = JSON.parse(readFileSync(new URL("../data/lineup.json", import.meta.url)));
const walk = JSON.parse(readFileSync(new URL("../data/walk_times.json", import.meta.url)));
const chk = (r, what) => { if (r.error) { console.error(what, r.error); process.exit(1); } };
chk(await sb.from("stages").upsert(lineup.stages.map((s, i) => ({ ...s, sort: i }))), "stages");
chk(await sb.from("sets").upsert(lineup.sets.map((s) => ({ id: s.id, day: s.day, stage_id: s.stage_id, artist: s.artist, members: s.members, start_at: s.start, end_at: s.end, end_is_estimated: s.end_is_estimated }))), "sets");
const wt = [];
for (const [a, row] of Object.entries(walk.minutes)) for (const [b, m] of Object.entries(row)) wt.push({ from_stage: a, to_stage: b, minutes: m });
chk(await sb.from("walk_times").upsert(wt), "walk_times");
const names = [...new Set(lineup.sets.flatMap((s) => [s.artist, ...s.members]))];
chk(await sb.from("artists").upsert(names.map((name) => ({ name })), { onConflict: "name", ignoreDuplicates: true }), "artists");
console.log(`Seeded ${lineup.stages.length} stages, ${lineup.sets.length} sets, ${wt.length} walk times, ${names.length} artists`);
