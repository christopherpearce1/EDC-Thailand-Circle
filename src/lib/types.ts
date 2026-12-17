export interface Stage { id: string; name: string }
export interface SetT { id: string; day: "fri" | "sat" | "sun"; stage_id: string; artist: string; members: string[]; start_at: string; end_at: string; end_is_estimated: boolean }
export interface Artist { name: string; genre_tags: string[]; subgenre: string | null; energy: number | null; bpm_range: string | null; vibe_blurb_en: string | null; vibe_blurb_th: string | null; confidence: number | null; preview_url: string | null; preview_track: string | null; cover_url: string | null }
export interface Pref { member_id: string; set_id: string; day: string; level: "like" | "must_see" }
export interface LineupData { stages: Stage[]; sets: SetT[]; artists: Artist[]; prefs: Pref[] }
