export interface StoredItem { type: "set" | "walk" | "break"; set_id?: string; stage_id?: string; from?: string; to?: string; arrive?: string; leave?: string; depart?: string; start?: string; end?: string; reason?: string }
export interface Notice { kind: "walk" | "leave_early"; to: string; minutes: number; depart?: string; at?: string; setId?: string; forSetId?: string | null }
export interface PlanRow { id: string; kind: string; owner_member_id: string | null; version: number; label_en: string; label_th: string; items: StoredItem[]; notices: Notice[]; explanation_en: string; explanation_th: string; diff_summary_en: string; diff_summary_th: string; score: number; source: string; created_at: string }
export interface MemberPlan { memberId: string; nickname: string; kind: string; items: StoredItem[] }
export interface PlansData {
  day: string; plans: PlanRow[]; myChoice: string | null; myPlan: PlanRow | null; updating: boolean;
  members: { id: string; nickname: string; avatar_color: string; choice: string | null; solo_ok: boolean }[];
  alone: { memberId: string; nickname: string; kind: string; start: number; end: number }[];
  splits: { at: number; groups: { stage: string; who: string[] }[] }[];
  memberPlans: MemberPlan[]; open: number; close: number;
  lastDownload: { plan_version: number; downloaded_at: string } | null; stale: boolean;
  votes?: Record<string, number>; alts?: Record<string, { set_id: string; votes: number }[]>;
}
export const KIND_ORDER = ["combined", "cluster_a", "cluster_b", "personal"];
