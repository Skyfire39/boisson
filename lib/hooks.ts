"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useSyncExternalStore } from "react";
import { db } from "./db";
import { sync } from "./sync";
import type { Client, Emballage, Entreprise, Produit } from "./types";

const VIDE: never[] = [];

export function useProduits(): Produit[] {
  return useLiveQuery(() => db.produits.orderBy("nom").toArray(), []) ?? VIDE;
}

export function useEmballages(): Emballage[] {
  return useLiveQuery(() => db.emballages.toArray(), []) ?? VIDE;
}

export function useClients(): Client[] {
  return useLiveQuery(() => db.clients.orderBy("nom").toArray(), []) ?? VIDE;
}

export function useCartes() {
  const produits = useProduits();
  const emballages = useEmballages();
  return useMemo(
    () => ({
      produits: new Map(produits.map((p) => [p.id, p])),
      emballages: new Map(emballages.map((e) => [e.id, e])),
    }),
    [produits, emballages],
  );
}

/** Compte emballage d'un client : { emballage_id: quantité } */
export function useCompte(clientId: string | null | undefined): Record<string, number> {
  return (
    useLiveQuery(async () => {
      if (!clientId) return {};
      const rows = await db.comptes.where("client_id").equals(clientId).toArray();
      return Object.fromEntries(rows.map((r) => [r.emballage_id, r.quantite]));
    }, [clientId]) ?? {}
  );
}

export function useTousComptes() {
  return useLiveQuery(() => db.comptes.toArray(), []) ?? VIDE;
}

export function useEntreprise(): Entreprise | undefined {
  return useLiveQuery(() => db.entreprise.get("entreprise"), []);
}

export function useSync() {
  return useSyncExternalStore(sync.abonner, sync.lire, sync.lire);
}
