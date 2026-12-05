import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const cle = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** null = mode 100 % local (IndexedDB), sans compte en ligne. */
export const supabase: SupabaseClient | null =
  url && cle ? createClient(url, cle, { auth: { persistSession: true, autoRefreshToken: true } }) : null;

export const modeEnLigne = supabase !== null;
