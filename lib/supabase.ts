import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
// Clé publique : « anon » (ancien nom) ou « publishable » selon le projet Supabase.
const cle = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** null = mode 100 % local (IndexedDB), sans compte en ligne. */
export const supabase: SupabaseClient | null =
  url && cle ? createClient(url, cle, { auth: { persistSession: true, autoRefreshToken: true } }) : null;

export const modeEnLigne = supabase !== null;

/** Abandonne l'attente après `ms` (réseau lent ou coupé) : renvoie `repli`. */
export function avecDelai<T>(p: Promise<T>, ms: number, repli: T): Promise<T> {
  return new Promise((ok) => {
    const t = setTimeout(() => ok(repli), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        ok(v);
      },
      () => {
        clearTimeout(t);
        ok(repli);
      },
    );
  });
}

export interface UtilisateurSession {
  id: string;
  email?: string;
}

/**
 * Utilisateur connecté, sans attendre le réseau. `getSession` peut rafraîchir
 * un jeton expiré et rester bloqué de longues secondes sur une connexion lente :
 * au-delà de 2,5 s on lit directement la session enregistrée sur l'appareil.
 */
export async function utilisateurConnecte(): Promise<UtilisateurSession | null> {
  if (!supabase) return null;
  const res = await avecDelai(supabase.auth.getSession(), 2500, null);
  if (res) return res.data.session?.user ?? null;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const cle = localStorage.key(i);
      if (!cle || !/^sb-.+-auth-token$/.test(cle)) continue;
      const u = JSON.parse(localStorage.getItem(cle) ?? "null")?.user;
      if (u?.id) return { id: u.id, email: u.email };
    }
  } catch {
    // session illisible : considérée comme absente
  }
  return null;
}

/** Message clair quand l'appel échoue faute de réseau. */
export function messageReseau(message: string): string {
  return /fetch|network|réseau|timeout|timed out|abort|load failed/i.test(message)
    ? "Pas de connexion Internet. Vérifiez le réseau puis réessayez."
    : message;
}
