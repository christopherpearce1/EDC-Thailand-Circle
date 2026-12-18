export const DAYS = ["fri", "sat", "sun"] as const;
export type Day = (typeof DAYS)[number];
export const DAY_DATE: Record<Day, string> = { fri: "2026-12-18", sat: "2026-12-19", sun: "2026-12-20" };
export const isDay = (d: unknown): d is Day => typeof d === "string" && (DAYS as readonly string[]).includes(d);
export const PLAN_KINDS = ["combined"] as const; // one group plan; close calls are shown as alternatives
export type AnyPlanKind = "combined" | "cluster_a" | "cluster_b";
export type PlanKind = AnyPlanKind | "personal";

/** "HH:MM" in Bangkok time for an ISO string or epoch minutes. */
export function hhmm(t: string | number): string {
  const ms = typeof t === "number" ? t * 60000 : Date.parse(t);
  const d = new Date(ms + 7 * 3600_000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}
/** Epoch minutes of local midnight at the start of a festival day. */
export const dayBase = (day: Day) => Math.round(Date.parse(`${DAY_DATE[day]}T00:00:00+07:00`) / 60000);
