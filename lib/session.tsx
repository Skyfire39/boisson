"use client";

// Session utilisateur : Supabase Auth si configuré, sinon utilisateurs locaux avec code PIN.

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { db, maintenant, uid } from "./db";
import type { Acteur } from "./ops";
import { chargerDemo } from "./seed";
import { supabase } from "./supabase";
import { demarrerSync, synchroniser } from "./sync";

export async function hacher(pin: string) {
  const data = new TextEncoder().encode(`boissons:${pin}`);
  const h = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

interface Ctx {
  acteur: Acteur | null;
  pret: boolean;
  connexionLocale: (userId: string, pin: string) => Promise<boolean>;
  connexionEnLigne: (email: string, motDePasse: string) => Promise<string | null>;
  deconnexion: () => Promise<void>;
}

const SessionCtx = createContext<Ctx | null>(null);
const CLE = "boissons:utilisateur";

/** Premier lancement en mode local : comptes par défaut + données de démo. */
let initialisation: Promise<void> | null = null;
function initialiserLocal() {
  initialisation ??= initialiser();
  return initialisation;
}
async function initialiser() {
  if ((await db.utilisateurs.count()) > 0) return;
  const t = maintenant();
  const admin = { id: uid(), nom: "Gérant", role: "admin" as const, pin: await hacher("1234"), actif: true, updated_at: t };
  await db.utilisateurs.bulkAdd([
    admin,
    { id: uid(), nom: "Vendeur", role: "vendeur", pin: await hacher("0000"), actif: true, updated_at: t },
  ]);
  if ((await db.produits.count()) === 0) await chargerDemo({ id: admin.id, nom: admin.nom, role: "admin" });
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [acteur, setActeur] = useState<Acteur | null>(null);
  const [pret, setPret] = useState(false);

  useEffect(() => {
    let annule = false;
    (async () => {
      if (supabase) {
        const { data } = await supabase.auth.getSession();
        const u = data.session?.user;
        if (u) {
          await synchroniser();
          const profil = await db.utilisateurs.get(u.id);
          if (!annule) setActeur({ id: u.id, nom: profil?.nom ?? u.email ?? "Utilisateur", role: profil?.role ?? "vendeur" });
        }
      } else {
        await initialiserLocal();
        const id = localStorage.getItem(CLE);
        const u = id ? await db.utilisateurs.get(id) : undefined;
        if (u?.actif && !annule) setActeur({ id: u.id, nom: u.nom, role: u.role });
      }
      demarrerSync();
      if (!annule) setPret(true);
    })();
    return () => {
      annule = true;
    };
  }, []);

  const connexionLocale = useCallback(async (userId: string, pin: string) => {
    const u = await db.utilisateurs.get(userId);
    if (!u || !u.actif || u.pin !== (await hacher(pin))) return false;
    localStorage.setItem(CLE, u.id);
    setActeur({ id: u.id, nom: u.nom, role: u.role });
    return true;
  }, []);

  const connexionEnLigne = useCallback(async (email: string, motDePasse: string) => {
    if (!supabase) return "Supabase n'est pas configuré.";
    const { data, error } = await supabase.auth.signInWithPassword({ email, password: motDePasse });
    if (error || !data.user) return error?.message ?? "Connexion impossible.";
    await synchroniser();
    const profil = await db.utilisateurs.get(data.user.id);
    setActeur({ id: data.user.id, nom: profil?.nom ?? email, role: profil?.role ?? "vendeur" });
    return null;
  }, []);

  const deconnexion = useCallback(async () => {
    localStorage.removeItem(CLE);
    if (supabase) await supabase.auth.signOut();
    setActeur(null);
  }, []);

  return (
    <SessionCtx.Provider value={{ acteur, pret, connexionLocale, connexionEnLigne, deconnexion }}>
      {children}
    </SessionCtx.Provider>
  );
}

export function useSession() {
  const c = useContext(SessionCtx);
  if (!c) throw new Error("SessionProvider manquant");
  return c;
}

/** Acteur connecté (les écrans protégés ne s'affichent qu'une fois connecté). */
export function useActeur(): Acteur {
  const { acteur } = useSession();
  if (!acteur) throw new Error("Non connecté");
  return acteur;
}
