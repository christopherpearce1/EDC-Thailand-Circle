"use client";
import { useCallback, useEffect, useState } from "react";

export const getToken = () => (typeof window === "undefined" ? null : localStorage.getItem("edc_token"));
export const setToken = (t: string) => localStorage.setItem("edc_token", t);

export class ApiError extends Error { constructor(public status: number, msg: string) { super(msg); } }

export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
  const tok = getToken();
  if (tok) headers["x-device-token"] = tok;
  let body = init.body;
  if (init.json !== undefined) { headers["content-type"] = "application/json"; body = JSON.stringify(init.json); }
  const r = await fetch(path, { ...init, headers, body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, j.error ?? `HTTP ${r.status}`);
  return j as T;
}

/** Retries a write until it succeeds (idempotent endpoints only). */
export async function apiRetry<T>(path: string, json: unknown, onRetry?: (n: number) => void): Promise<T> {
  for (let n = 0; ; n++) {
    try { return await api<T>(path, { method: "POST", json }); }
    catch (e) {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) throw e;
      onRetry?.(n + 1);
      await new Promise((r) => setTimeout(r, Math.min(15000, 1000 * 2 ** n)));
    }
  }
}

export function usePoll<T>(path: string | null, ms: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const load = useCallback(async () => {
    if (!path) return;
    try { setData(await api<T>(path)); setError(null); } catch (e) { setError(e as ApiError); }
  }, [path]);
  useEffect(() => {
    load();
    if (!ms) return;
    const id = setInterval(() => { if (document.visibilityState === "visible") load(); }, ms);
    return () => clearInterval(id);
  }, [load, ms]);
  return { data, error, reload: load, setData };
}
