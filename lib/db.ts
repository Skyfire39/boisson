// Base locale IndexedDB (Dexie). Fonctionne hors ligne ; les opérations
// sont mises en file d'attente (outbox) et envoyées à Supabase au retour du réseau.

import Dexie, { type Table } from "dexie";
import type {
  Client,
  CompteEmballage,
  CompteFournisseur,
  Compteur,
  Emballage,
  Entreprise,
  Fournisseur,
  MouvementStock,
  OutboxEntry,
  Paiement,
  Produit,
  Reception,
  Retour,
  Utilisateur,
  Vente,
} from "./types";

export interface Meta {
  cle: string;
  valeur: unknown;
}

export class BoissonsDB extends Dexie {
  produits!: Table<Produit, string>;
  emballages!: Table<Emballage, string>;
  clients!: Table<Client, string>;
  comptes!: Table<CompteEmballage, [string, string]>;
  fournisseurs!: Table<Fournisseur, string>;
  comptesFournisseur!: Table<CompteFournisseur, [string, string]>;
  ventes!: Table<Vente, string>;
  retours!: Table<Retour, string>;
  paiements!: Table<Paiement, string>;
  receptions!: Table<Reception, string>;
  mouvements!: Table<MouvementStock, string>;
  utilisateurs!: Table<Utilisateur, string>;
  entreprise!: Table<Entreprise, string>;
  compteurs!: Table<Compteur, string>;
  outbox!: Table<OutboxEntry, number>;
  meta!: Table<Meta, string>;

  constructor() {
    super("boissons-gros");
    this.version(1).stores({
      produits: "id, nom, categorie, actif",
      emballages: "id, nom, est_consigne",
      clients: "id, nom, type, solde",
      comptes: "[client_id+emballage_id], client_id, emballage_id",
      fournisseurs: "id, nom",
      comptesFournisseur: "[fournisseur_id+emballage_id], fournisseur_id",
      ventes: "id, numero, date, client_id",
      retours: "id, numero, date, client_id",
      paiements: "id, numero, date, client_id",
      receptions: "id, numero, date, fournisseur_id",
      mouvements: "id, date, cible_id, type",
      utilisateurs: "id, nom",
      entreprise: "id",
      compteurs: "cle",
      outbox: "++seq",
      meta: "cle",
    });
  }
}

export const db = new BoissonsDB();

export const toutesLesTables = () => db.tables;

export const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
      });

export const maintenant = () => new Date().toISOString();
