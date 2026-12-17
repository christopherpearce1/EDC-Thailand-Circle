import { db, must } from "@/lib/server/db";
import { handle, requireMember } from "@/lib/server/auth";

export const GET = handle(async (req) => {
  const me = await requireMember(req);
  const [stages, sets, artists, members] = await Promise.all([
    db().from("stages").select("id,name").order("sort"),
    db().from("sets").select("id,day,stage_id,artist,members,start_at,end_at,end_is_estimated").order("start_at"),
    db().from("artists").select("name,genre_tags,subgenre,energy,bpm_range,vibe_blurb_en,vibe_blurb_th,confidence,preview_url,preview_track,cover_url"),
    db().from("members").select("id").eq("circle_id", me.circle_id),
  ]);
  const ids = must(members).map((m: { id: string }) => m.id);
  const prefs = must(await db().from("prefs").select("member_id,set_id,day,level").in("member_id", ids));
  return Response.json({ stages: must(stages), sets: must(sets), artists: must(artists), prefs });
});
