import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// A chave "publishable" é pública por definição: pode ficar no navegador.
// A proteção dos dados vem das regras RLS em supabase/schema.sql.
export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://jmufmyvyabtbbyaaajdc.supabase.co";
export const SUPABASE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_WwsKgyfnndiQKLFp-CmRag_QBGcCqBq";

let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient {
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true },
    });
  }
  return client;
}
