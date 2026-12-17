import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;
export function db(): SupabaseClient {
  if (!client) {
    const e = process.env;
    const url = (e.NEXT_PUBLIC_SUPABASE_URL || e.SUPABASE_URL || "").trim();
    const key = (e.SUPABASE_SERVICE_ROLE_KEY || e.SUPABASE_SERVICE_KEY || e.SUPABASE_SECRET_KEY || "").trim();
    const missing = [!url && "NEXT_PUBLIC_SUPABASE_URL", !key && "SUPABASE_SERVICE_ROLE_KEY"].filter(Boolean);
    if (missing.length) throw new Error(`Missing env var on the server: ${missing.join(", ")}`);
    client = createClient(url, key, { auth: { persistSession: false } });
  }
  return client;
}

export function must<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}
