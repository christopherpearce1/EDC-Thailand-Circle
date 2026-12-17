"use client";
import { useCallback, useState } from "react";
import { apiRetry } from "./client";
import type { Pref, SetT } from "./types";

/** Optimistic ♥/⭐ with automatic retry. */
export function usePrefs(meId: string | undefined, prefs: Pref[] | undefined, setPrefs: (f: (p: Pref[]) => Pref[]) => void) {
  const [pending, setPending] = useState<Record<string, number>>({});
  const mine = new Map((prefs ?? []).filter((p) => p.member_id === meId).map((p) => [p.set_id, p.level]));

  const write = useCallback(async (set: SetT, level: "like" | "must_see" | null) => {
    if (!meId) return;
    setPrefs((ps) => {
      let next = ps.filter((p) => !(p.member_id === meId && p.set_id === set.id));
      if (level === "must_see") next = next.map((p) => (p.member_id === meId && p.day === set.day && p.level === "must_see" ? { ...p, level: "like" } : p));
      if (level) next.push({ member_id: meId, set_id: set.id, day: set.day, level });
      return next;
    });
    setPending((p) => ({ ...p, [set.id]: 0 }));
    try { await apiRetry("/api/prefs", { setId: set.id, level }, (n) => setPending((p) => ({ ...p, [set.id]: n }))); }
    finally { setPending((p) => { const { [set.id]: _, ...rest } = p; return rest; }); }
  }, [meId, setPrefs]);

  return { mine, pending, write };
}
