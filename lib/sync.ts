// Synchronisation IndexedDB <-> Supabase.
// Montée : les opérations de l'outbox sont envoyées dans l'ordre à
// appliquer_operation (transactionnelle et idempotente côté serveur).
// Descente : uniquement quand l'outbox est vide, on récupère les lignes
// modifiées depuis la dernière synchronisation (état serveur = référence).

import { db } from "./db";
import { messageReseau, supabase, utilisateurConnecte } from "./supabase";

/** Un appel réseau ne doit jamais bloquer la synchronisation indéfiniment. */
const DELAI_RPC = 20_000;

export interface EtatSync {
  enLigne: boolean;
  enCours: boolean;
  enAttente: number;
  derniere: string | null;
  erreur: string | null;
}

let etat: EtatSync = { enLigne: true, enCours: false, enAttente: 0, derniere: null, erreur: null };
const abonnes = new Set<() => void>();

function maj(p: Partial<EtatSync>) {
  etat = { ...etat, ...p };
  abonnes.forEach((f) => f());
}

export const sync = {
  lire: () => etat,
  abonner(f: () => void) {
    abonnes.add(f);
    return () => {
      abonnes.delete(f);
    };
  },
};

export async function compterAttente() {
  maj({ enAttente: await db.outbox.count() });
}

const TABLES_PULL: Record<string, string> = {
  produits: "produits",
  emballages: "emballages",
  clients: "clients",
  comptes: "comptes",
  fournisseurs: "fournisseurs",
  comptesFournisseur: "comptesFournisseur",
  utilisateurs: "utilisateurs",
  entreprise: "entreprise",
  ventes: "ventes",
  retours: "retours",
  paiements: "paiements",
  receptions: "receptions",
  mouvements: "mouvements",
};

export async function synchroniser(): Promise<void> {
  if (typeof navigator !== "undefined") maj({ enLigne: navigator.onLine });
  await compterAttente();
  if (!supabase || etat.enCours || (typeof navigator !== "undefined" && !navigator.onLine)) return;
  if (!(await utilisateurConnecte())) return;

  maj({ enCours: true, erreur: null });
  try {
    // 1) Montée
    const file = await db.outbox.orderBy("seq").toArray();
    for (const entree of file) {
      const { error } = await supabase
        .rpc("appliquer_operation", { op: entree.op })
        .abortSignal(AbortSignal.timeout(DELAI_RPC));
      if (error) {
        await db.outbox.update(entree.seq!, { tentatives: entree.tentatives + 1, erreur: error.message });
        throw new Error(error.message);
      }
      await db.outbox.delete(entree.seq!);
      await compterAttente();
    }

    // 2) Descente
    const meta = await db.meta.get("derniere_sync");
    const depuis = (meta?.valeur as string) ?? "1970-01-01T00:00:00Z";
    const { data, error } = await supabase
      .rpc("changements_depuis", { depuis })
      .abortSignal(AbortSignal.timeout(DELAI_RPC * 3));
    if (error) throw new Error(error.message);
    if (data && (await db.outbox.count()) === 0) {
      await db.transaction("rw", db.tables, async () => {
        for (const [cle, table] of Object.entries(TABLES_PULL)) {
          const rows = (data as Record<string, unknown[]>)[cle];
          if (rows?.length) await db.table(table).bulkPut(rows);
        }
        // Recaler les compteurs de numérotation sur les documents des autres appareils
        for (const cle of ["ventes", "retours", "paiements", "receptions"]) {
          for (const row of ((data as Record<string, { numero?: string }[]>)[cle] ?? [])) {
            const m = /^([A-Z]+-\d{4})-(\d+)$/.exec(row.numero ?? "");
            if (!m) continue;
            const c = await db.compteurs.get(m[1]);
            if (!c || c.valeur < Number(m[2])) await db.compteurs.put({ cle: m[1], valeur: Number(m[2]) });
          }
        }
        await db.meta.put({ cle: "derniere_sync", valeur: data.serveur });
      });
    }
    maj({ derniere: new Date().toISOString() });
  } catch (e) {
    maj({ erreur: messageReseau(e instanceof Error ? e.message : String(e)) });
  } finally {
    maj({ enCours: false });
  }
}

let demarre = false;
export function demarrerSync() {
  if (demarre || typeof window === "undefined") return;
  demarre = true;
  const go = () => void synchroniser();
  window.addEventListener("online", go);
  window.addEventListener("offline", () => maj({ enLigne: false }));
  window.addEventListener("boissons:operation", go);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && go());
  setInterval(go, 60_000);
  go();
}
