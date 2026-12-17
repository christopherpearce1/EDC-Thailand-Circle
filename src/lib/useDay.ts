"use client";
import { useCallback, useEffect, useState } from "react";
import type { Day } from "./days";

function defaultDay(): Day {
  const now = Date.now();
  if (now >= Date.parse("2026-12-20T06:00:00+07:00")) return "sun";
  if (now >= Date.parse("2026-12-19T06:00:00+07:00")) return "sat";
  return "fri";
}
export function useDay() {
  const [day, setDayState] = useState<Day>("fri");
  useEffect(() => {
    const q = new URLSearchParams(location.search).get("day");
    const saved = sessionStorage.getItem("edc_day");
    setDayState(q === "fri" || q === "sat" || q === "sun" ? q : saved === "fri" || saved === "sat" || saved === "sun" ? saved : defaultDay());
  }, []);
  const setDay = useCallback((d: Day) => { setDayState(d); sessionStorage.setItem("edc_day", d); history.replaceState(null, "", `?day=${d}`); }, []);
  return [day, setDay] as const;
}
