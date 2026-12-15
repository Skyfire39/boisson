// Opérations métier transactionnelles.
// Chaque opération : (1) recalcule tout à partir de l'état courant de la base,
// (2) écrit documents + stocks + comptes + soldes dans UNE transaction IndexedDB,
// (3) dépose l'opération dans l'outbox pour Supabase (même format, mêmes deltas).

import {
  calculerPaiement,
  calculerReception,
  calculerRetour,
  calculerVente,
  type ArticlePanier,
  type SaisieEmballage,
  type SaisieReception,
  type SaisieRetour,
} from "./calc";
import { db, maintenant, uid } from "./db";
import type {
  Client,
  Effet,
  Emballage,
  Entreprise,
  Fournisseur,
  ModePaiement,
  MouvementStock,
  Operation,
  Paiement,
  Produit,
  Reception,
  Retour,
  Role,
  TableReference,
  TypeMouvement,
  Vente,
} from "./types";

export interface Acteur {
  id: string;
  nom: string;
  role: Role;
}

export class ErreurMetier extends Error {}

const COMPTEURS: Record<TableReference, string[]> = {
  produits: ["stock"],
  emballages: ["stock_vide"],
  clients: ["solde"],
  fournisseurs: [],
  utilisateurs: [],
  entreprise: [],
};

// ---------------------------------------------------------------------
// Application d'une opération à la base locale (appelée dans une transaction)
// ---------------------------------------------------------------------

export async function appliquerOperation(op: Operation) {
  for (const [table, rows] of Object.entries(op.references) as [TableReference, Record<string, unknown>[]][]) {
    const t = db.table(table);
    for (const row of rows) {
      const existant = (await t.get(row.id as string)) as Record<string, unknown> | undefined;
      const fusion: Record<string, unknown> = { ...row };
      for (const c of COMPTEURS[table]) fusion[c] = existant ? existant[c] : 0;
      if (existant && "pin" in existant && !("pin" in row)) fusion.pin = existant.pin;
      await t.put(fusion);
    }
  }
  for (const [table, rows] of Object.entries(op.documents)) {
    await db.table(table).bulkAdd(rows);
  }
  const ts = maintenant();
  for (const e of op.effets) {
    switch (e.kind) {
      case "stock_produit": {
        const p = await db.produits.get(e.id);
        if (p) await db.produits.update(e.id, { stock: p.stock + e.delta, updated_at: ts });
        break;
      }
      case "stock_vide": {
        const x = await db.emballages.get(e.id);
        if (x?.est_consigne) await db.emballages.update(e.id, { stock_vide: x.stock_vide + e.delta, updated_at: ts });
        break;
      }
      case "solde_client": {
        const c = await db.clients.get(e.client_id);
        if (c) await db.clients.update(e.client_id, { solde: c.solde + e.delta, updated_at: ts });
        break;
      }
      case "compte_client": {
        const emb = await db.emballages.get(e.emballage_id);
        if (!emb?.est_consigne) throw new ErreurMetier("Les emballages jetables ne sont pas suivis.");
        const c = await db.comptes.get([e.client_id, e.emballage_id]);
        const quantite = (c?.quantite ?? 0) + e.delta;
        if (quantite < 0 && !op.autoriser_negatif)
          throw new ErreurMetier(`Le compte « ${emb.nom} » deviendrait négatif : confirmation requise.`);
        await db.comptes.put({ client_id: e.client_id, emballage_id: e.emballage_id, quantite, updated_at: ts });
        break;
      }
      case "compte_fournisseur": {
        const c = await db.comptesFournisseur.get([e.fournisseur_id, e.emballage_id]);
        await db.comptesFournisseur.put({
          fournisseur_id: e.fournisseur_id,
          emballage_id: e.emballage_id,
          quantite: (c?.quantite ?? 0) + e.delta,
          updated_at: ts,
        });
        break;
      }
    }
  }
}

type Constructeur<T> = () => Promise<{ op: Omit<Operation, "id" | "date" | "user_id">; resultat: T }>;

async function executer<T>(acteur: Acteur, construire: Constructeur<T>): Promise<T> {
  const resultat = await db.transaction("rw", db.tables, async () => {
    const { op, resultat } = await construire();
    const complete: Operation = { id: uid(), date: maintenant(), user_id: acteur.id, ...op };
    await appliquerOperation(complete);
    await db.outbox.add({ op: complete, tentatives: 0, erreur: null });
    return resultat;
  });
  if (typeof window !== "undefined") window.dispatchEvent(new Event("boissons:operation"));
  return resultat;
}

async function prochainNumero(prefixe: string, date = new Date()): Promise<string> {
  const cle = `${prefixe}-${date.getFullYear()}`;
  const c = await db.compteurs.get(cle);
  const valeur = (c?.valeur ?? 0) + 1;
  await db.compteurs.put({ cle, valeur });
  return `${cle}-${String(valeur).padStart(4, "0")}`;
}

async function cartes() {
  const [produits, emballages] = await Promise.all([db.produits.toArray(), db.emballages.toArray()]);
  return {
    produits: new Map(produits.map((p) => [p.id, p])),
    emballages: new Map(emballages.map((e) => [e.id, e])),
  };
}

export async function compteClient(clientId: string): Promise<Record<string, number>> {
  const rows = await db.comptes.where("client_id").equals(clientId).toArray();
  return Object.fromEntries(rows.map((r) => [r.emballage_id, r.quantite]));
}

function mouvement(
  acteur: Acteur,
  date: string,
  type: TypeMouvement,
  cible: "produit" | "emballage",
  cible_id: string,
  cible_nom: string,
  delta: number,
  stock_apres: number,
  document: string,
  note = "",
): MouvementStock {
  return {
    id: uid(), date, type, cible, cible_id, cible_nom, delta, stock_apres, document, note,
    user_id: acteur.id, user_nom: acteur.nom, updated_at: date,
  };
}

// ---------------------------------------------------------------------
// Vente
// ---------------------------------------------------------------------

export interface DemandeVente {
  client_id: string | null;
  panier: ArticlePanier[];
  saisies: Record<string, SaisieEmballage>;
  remise: number;
  recu: number;
  mode: ModePaiement;
  autoriserNegatif: boolean;
  /** L'excédent versé est déduit de la dette du client au lieu d'être rendu. */
  surCompte?: boolean;
  date?: Date;
}

export async function enregistrerVente(acteur: Acteur, d: DemandeVente): Promise<Vente> {
  return executer(acteur, async () => {
    const { produits, emballages } = await cartes();
    const client = d.client_id ? await db.clients.get(d.client_id) : null;
    if (d.client_id && !client) throw new ErreurMetier("Client introuvable.");
    const compte = client ? await compteClient(client.id) : null;
    const remise = acteur.role === "admin" ? d.remise : 0;
    const r = calculerVente({
      panier: d.panier, produits, emballages, tarif: client?.tarif ?? "detail",
      remise, saisies: d.saisies, compte,
    });
    if (!r.lignes.length && !r.emballages.length) throw new ErreurMetier("Le panier est vide.");
    if (r.depassements.length && !d.autoriserNegatif)
      throw new ErreurMetier("Le client rapporte plus d'emballages qu'il n'en doit : confirmation requise.");
    for (const [pid, unites] of Object.entries(r.unites_par_produit)) {
      const p = produits.get(pid)!;
      if (p.stock < unites) throw new ErreurMetier(`Stock insuffisant pour ${p.nom} ${p.format} (${p.stock} en stock).`);
    }
    const recu = d.mode === "credit" ? 0 : d.recu;
    const pay = calculerPaiement(r.net, recu, !client, !!d.surCompte && d.mode !== "credit");
    if (pay.erreur) throw new ErreurMetier(pay.erreur);

    const dateObj = d.date ?? new Date();
    const date = dateObj.toISOString();
    const numero = await prochainNumero("FAC", dateObj);
    const effets: Effet[] = [];
    const mouvements: MouvementStock[] = [];

    for (const [pid, unites] of Object.entries(r.unites_par_produit)) {
      const p = produits.get(pid)!;
      effets.push({ kind: "stock_produit", id: pid, delta: -unites });
      mouvements.push(mouvement(acteur, date, "vente", "produit", pid, `${p.nom} ${p.format}`, -unites, p.stock - unites, numero));
    }
    for (const l of r.emballages) {
      if (l.rendus > 0) {
        const e = emballages.get(l.emballage_id)!;
        effets.push({ kind: "stock_vide", id: e.id, delta: l.rendus });
        mouvements.push(mouvement(acteur, date, "vente", "emballage", e.id, e.nom, l.rendus, e.stock_vide + l.rendus, numero, "Vides rendus à la vente"));
      }
      const deltaCompte = l.sortis - l.achetes - l.rendus;
      if (client && deltaCompte !== 0)
        effets.push({ kind: "compte_client", client_id: client.id, emballage_id: l.emballage_id, delta: deltaCompte });
    }
    if (client && pay.reste !== 0) effets.push({ kind: "solde_client", client_id: client.id, delta: pay.reste });

    const vente: Vente = {
      id: uid(), numero, date,
      client_id: client?.id ?? null,
      client_nom: client?.nom ?? "Client passager",
      user_id: acteur.id, user_nom: acteur.nom,
      lignes: r.lignes,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      emballages: r.emballages.map(({ sortis_auto, ...l }) => l),
      total_liquide: r.total_liquide, remise: r.remise, consigne: r.consigne,
      emballages_achetes: r.emballages_achetes, deconsigne: r.deconsigne, net: r.net,
      paye: pay.paye, mode_paiement: pay.reste > 0 && pay.paye === 0 ? "credit" : d.mode,
      reste: pay.reste,
      situation: client ? r.situation : {},
      solde_apres: (client?.solde ?? 0) + pay.reste,
      updated_at: date,
    };
    return {
      op: {
        type: "vente",
        documents: { ventes: [vente as unknown as Record<string, unknown>], mouvements: mouvements as unknown as Record<string, unknown>[] },
        references: {},
        effets,
        autoriser_negatif: d.autoriserNegatif,
      },
      resultat: vente,
    };
  });
}

// ---------------------------------------------------------------------
// Retour d'emballages (déconsignation)
// ---------------------------------------------------------------------

export interface DemandeRetour {
  /** null : client passager (déconsignation en espèces, sans compte). */
  client_id: string | null;
  saisies: SaisieRetour[];
  mode: "especes" | "compte";
  autoriserNegatif: boolean;
}

export async function enregistrerRetour(acteur: Acteur, d: DemandeRetour): Promise<Retour> {
  return executer(acteur, async () => {
    const { emballages } = await cartes();
    const client = d.client_id ? await db.clients.get(d.client_id) : null;
    if (d.client_id && !client) throw new ErreurMetier("Client introuvable.");
    if (!client && d.mode !== "especes") throw new ErreurMetier("Un client passager est remboursé en espèces.");
    const compte = client ? await compteClient(client.id) : {};
    const r = calculerRetour(d.saisies, emballages, compte, !client);
    if (!r.lignes.length) throw new ErreurMetier("Aucun emballage saisi.");
    if (r.depassements.length && !d.autoriserNegatif)
      throw new ErreurMetier("Le client rapporte plus que ce qu'il doit : confirmation requise.");

    const date = maintenant();
    const numero = await prochainNumero("RET");
    const effets: Effet[] = [];
    const mouvements: MouvementStock[] = [];
    for (const l of r.lignes) {
      if (client) effets.push({ kind: "compte_client", client_id: client.id, emballage_id: l.emballage_id, delta: -(l.rendus + l.achetes) });
      if (l.rendus) {
        const e = emballages.get(l.emballage_id)!;
        effets.push({ kind: "stock_vide", id: e.id, delta: l.rendus });
        mouvements.push(mouvement(acteur, date, "retour_client", "emballage", e.id, e.nom, l.rendus, e.stock_vide + l.rendus, numero));
      }
    }
    // Mode « compte » : le net (remboursement ou achat) passe sur le solde du client.
    const deltaSolde = client && d.mode === "compte" ? -r.net : 0;
    if (client && deltaSolde) effets.push({ kind: "solde_client", client_id: client.id, delta: deltaSolde });

    const retour: Retour = {
      id: uid(), numero, date, client_id: client?.id ?? null, client_nom: client?.nom ?? "Client passager",
      user_id: acteur.id, user_nom: acteur.nom, lignes: r.lignes,
      total_rembourse: r.total_rembourse, total_achat: r.total_achat, net: r.net,
      mode: d.mode, situation: r.situation, solde_apres: (client?.solde ?? 0) + deltaSolde, updated_at: date,
    };
    return {
      op: {
        type: "retour",
        documents: { retours: [retour as unknown as Record<string, unknown>], mouvements: mouvements as unknown as Record<string, unknown>[] },
        references: {}, effets, autoriser_negatif: d.autoriserNegatif,
      },
      resultat: retour,
    };
  });
}

// ---------------------------------------------------------------------
// Paiement d'une dette client
// ---------------------------------------------------------------------

export async function enregistrerPaiement(
  acteur: Acteur,
  d: { client_id: string; montant: number; mode: ModePaiement; note: string },
): Promise<Paiement> {
  return executer(acteur, async () => {
    const client = await db.clients.get(d.client_id);
    if (!client) throw new ErreurMetier("Client introuvable.");
    const montant = Math.round(d.montant);
    if (montant <= 0) throw new ErreurMetier("Montant invalide.");
    const date = maintenant();
    const p: Paiement = {
      id: uid(), numero: await prochainNumero("PAY"), date, client_id: client.id, client_nom: client.nom,
      montant, mode: d.mode, note: d.note, user_id: acteur.id, user_nom: acteur.nom,
      solde_apres: client.solde - montant, updated_at: date,
    };
    return {
      op: {
        type: "paiement",
        documents: { paiements: [p as unknown as Record<string, unknown>] },
        references: {},
        effets: [{ kind: "solde_client", client_id: client.id, delta: -montant }],
        autoriser_negatif: false,
      },
      resultat: p,
    };
  });
}

// ---------------------------------------------------------------------
// Réception fournisseur
// ---------------------------------------------------------------------

export async function enregistrerReception(
  acteur: Acteur,
  d: { fournisseur_id: string; saisies: SaisieReception[]; videsRendus: Record<string, number> },
): Promise<Reception> {
  if (acteur.role !== "admin") throw new ErreurMetier("Réservé à l'administrateur.");
  return executer(acteur, async () => {
    const { produits, emballages } = await cartes();
    const f = await db.fournisseurs.get(d.fournisseur_id);
    if (!f) throw new ErreurMetier("Fournisseur introuvable.");
    const r = calculerReception(d.saisies, produits, emballages, d.videsRendus);
    if (!r.lignes.length && !r.emballages.length) throw new ErreurMetier("Rien à enregistrer.");
    for (const l of r.emballages) {
      const e = emballages.get(l.emballage_id)!;
      if (l.rendus > e.stock_vide) throw new ErreurMetier(`Seulement ${e.stock_vide} « ${e.nom} » vides en magasin.`);
    }
    const date = maintenant();
    const numero = await prochainNumero("REC");
    const effets: Effet[] = [];
    const mouvements: MouvementStock[] = [];
    for (const l of r.lignes) {
      const p = produits.get(l.produit_id)!;
      effets.push({ kind: "stock_produit", id: p.id, delta: l.unites });
      mouvements.push(mouvement(acteur, date, "reception", "produit", p.id, l.designation, l.unites, p.stock + l.unites, numero));
    }
    for (const l of r.emballages) {
      const e = emballages.get(l.emballage_id)!;
      if (l.rendus) {
        effets.push({ kind: "stock_vide", id: e.id, delta: -l.rendus });
        mouvements.push(mouvement(acteur, date, "retour_fournisseur", "emballage", e.id, e.nom, -l.rendus, e.stock_vide - l.rendus, numero));
      }
      effets.push({ kind: "compte_fournisseur", fournisseur_id: f.id, emballage_id: e.id, delta: l.sortis - l.rendus });
    }
    const rec: Reception = {
      id: uid(), numero, date, fournisseur_id: f.id, fournisseur_nom: f.nom, lignes: r.lignes,
      emballages: r.emballages, total_achat: r.total_achat, consigne_nette: r.consigne_nette,
      total: r.total, user_id: acteur.id, user_nom: acteur.nom, updated_at: date,
    };
    return {
      op: {
        type: "reception",
        documents: { receptions: [rec as unknown as Record<string, unknown>], mouvements: mouvements as unknown as Record<string, unknown>[] },
        references: {}, effets, autoriser_negatif: false,
      },
      resultat: rec,
    };
  });
}

// ---------------------------------------------------------------------
// Ajustement / casse / inventaire
// ---------------------------------------------------------------------

export async function ajusterStock(
  acteur: Acteur,
  d: { cible: "produit" | "emballage"; id: string; type: "ajustement" | "casse" | "inventaire"; valeur: number; note: string },
) {
  if (acteur.role !== "admin" && d.type !== "casse") throw new ErreurMetier("Réservé à l'administrateur.");
  return executer(acteur, async () => {
    const x = d.cible === "produit" ? await db.produits.get(d.id) : await db.emballages.get(d.id);
    if (!x) throw new ErreurMetier("Article introuvable.");
    const actuel = "stock" in x ? x.stock : x.stock_vide;
    const nom = "format" in x ? `${x.nom} ${x.format}` : x.nom;
    // inventaire : valeur = quantité comptée ; casse : quantité perdue ; ajustement : delta signé
    const delta = d.type === "inventaire" ? d.valeur - actuel : d.type === "casse" ? -Math.abs(d.valeur) : d.valeur;
    if (delta === 0) throw new ErreurMetier("Aucun changement.");
    if (actuel + delta < 0)
      throw new ErreurMetier(`Impossible : seulement ${actuel} en stock pour « ${nom} ». Faites plutôt un inventaire.`);
    const date = maintenant();
    const m = mouvement(acteur, date, d.type, d.cible, d.id, nom, delta, actuel + delta, "", d.note);
    return {
      op: {
        type: "mouvement",
        documents: { mouvements: [m as unknown as Record<string, unknown>] },
        references: {},
        effets: [d.cible === "produit" ? { kind: "stock_produit", id: d.id, delta } : { kind: "stock_vide", id: d.id, delta }],
        autoriser_negatif: false,
      },
      resultat: m,
    };
  });
}

// ---------------------------------------------------------------------
// Données de référence (produits, emballages, clients, fournisseurs, entreprise)
// ---------------------------------------------------------------------

type RefRow = Produit | Emballage | Client | Fournisseur | Entreprise;

export async function sauverReference(acteur: Acteur, table: TableReference, row: RefRow) {
  if (acteur.role !== "admin" && !["clients", "fournisseurs"].includes(table))
    throw new ErreurMetier("Seul un administrateur peut modifier ces informations.");
  return executer(acteur, async () => {
    const existant = await db.table(table).get(row.id);
    const date = maintenant();
    const ligne: Record<string, unknown> = { ...row, updated_at: date };
    const effets: Effet[] = [];
    const mouvements: MouvementStock[] = [];
    // Les compteurs ne sont jamais écrasés : une valeur initiale devient un effet (delta).
    if (!existant) {
      if (table === "produits" && (row as Produit).stock) {
        const p = row as Produit;
        effets.push({ kind: "stock_produit", id: p.id, delta: p.stock });
        mouvements.push(mouvement(acteur, date, "inventaire", "produit", p.id, `${p.nom} ${p.format}`, p.stock, p.stock, "", "Stock initial"));
      }
      if (table === "emballages" && (row as Emballage).stock_vide && (row as Emballage).est_consigne) {
        const e = row as Emballage;
        effets.push({ kind: "stock_vide", id: e.id, delta: e.stock_vide });
        mouvements.push(mouvement(acteur, date, "inventaire", "emballage", e.id, e.nom, e.stock_vide, e.stock_vide, "", "Stock initial"));
      }
      if (table === "clients" && (row as Client).solde)
        effets.push({ kind: "solde_client", client_id: row.id, delta: (row as Client).solde });
    }
    for (const c of COMPTEURS[table]) ligne[c] = 0;
    return {
      op: {
        type: "reference",
        documents: mouvements.length ? { mouvements: mouvements as unknown as Record<string, unknown>[] } : {},
        references: { [table]: [ligne] },
        effets,
        autoriser_negatif: false,
      },
      resultat: row,
    };
  });
}

/** Reprise d'un compte emballage existant (saisie initiale d'un client). */
export async function reprendreCompte(acteur: Acteur, clientId: string, quantites: Record<string, number>) {
  if (acteur.role !== "admin") throw new ErreurMetier("Réservé à l'administrateur.");
  return executer(acteur, async () => {
    const compte = await compteClient(clientId);
    const effets: Effet[] = Object.entries(quantites)
      .map(([emballage_id, q]) => ({ emballage_id, delta: q - (compte[emballage_id] ?? 0) }))
      .filter((x) => x.delta !== 0)
      .map((x) => ({ kind: "compte_client" as const, client_id: clientId, ...x }));
    return {
      op: { type: "reference", documents: {}, references: {}, effets, autoriser_negatif: false },
      resultat: null,
    };
  });
}
