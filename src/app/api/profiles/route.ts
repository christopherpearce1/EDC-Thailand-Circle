import { db, must } from "@/lib/server/db";
import { handle } from "@/lib/server/auth";

// For a device that isn't signed in: which circle's profile picker to show (the main, non-demo circle).
export const GET = handle(async () => {
  const circles = must(await db().from("circles").select("id,name,invite_code").neq("name", "Demo Circle")) as { id: string; name: string; invite_code: string }[];
  if (!circles.length) return Response.json({ code: null });
  const counts = await Promise.all(circles.map(async (c) => (await db().from("members").select("id", { count: "exact", head: true }).eq("circle_id", c.id)).count ?? 0));
  const best = circles[counts.indexOf(Math.max(...counts))];
  return Response.json({ code: best.invite_code, name: best.name });
});
