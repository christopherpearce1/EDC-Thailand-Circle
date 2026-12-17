/** All planner times are epoch minutes (Date.parse(iso) / 60000). */
export type Min = number;

export interface PSet {
  id: string;
  stageId: string;
  start: Min;
  end: Min;
  /** Combined (or cluster) interest of the circle in this set. */
  interest: number;
  mustSeeBy?: string[];
}

export type WalkMatrix = Record<string, Record<string, number>>;

export interface Problem {
  sets: PSet[];
  walk: WalkMatrix;
  open: Min;
  close: Min;
}

export type PlanItem =
  | { type: "set"; setId: string; stageId: string; arrive: Min; leave: Min }
  | { type: "walk"; from: string; to: string; depart: Min; arrive: Min }
  | { type: "break"; start: Min; end: Min; reason?: string };

export type Notice =
  | { kind: "walk"; to: string; depart: Min; minutes: number }
  | { kind: "leave_early"; setId: string; at: Min; forSetId: string | null; to: string; minutes: number };

export const itemStart = (i: PlanItem) => (i.type === "set" ? i.arrive : i.type === "walk" ? i.depart : i.start);
export const itemEnd = (i: PlanItem) => (i.type === "set" ? i.leave : i.type === "walk" ? i.arrive : i.end);
export const toMin = (iso: string): Min => Math.round(Date.parse(iso) / 60000);
export const toIso = (m: Min): string => {
  // Render in Asia/Bangkok (+07:00, no DST)
  const d = new Date((m + 7 * 60) * 60000);
  return d.toISOString().replace(/\.\d{3}Z$/, "+07:00");
};
