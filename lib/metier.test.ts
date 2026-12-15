// Recette métier : une journée complète dans un dépôt de boissons d'Antananarivo.
// Chaque étape passe par les vraies opérations (IndexedDB), puis toute la journée
// est rejouée sur le schéma PostgreSQL (PGlite) : les deux bases doivent concorder.

import "fake-indexeddb/auto";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { calculerPaiement, calculerRetour } from "./calc";
import { db, maintenant, uid } from "./db";
import {
  ErreurMetier, ajusterStock, compteClient, enregistrerPaiement, enregistrerRetour, enregistrerVente,
  reprendreCompte, sauverReference,
} from "./ops";
import { libelleReste, numeroWhatsApp } from "./pdf";
import { caisse, debutJour } from "./stats";
import type { Client, Emballage, Produit } from "./types";

const ADMIN = "33333333-3333-4333-8333-333333333333";
const gerant = { id: ADMIN, nom: "Gérant", role: "admin" as const };
const vendeur = { id: "44444444-4444-4444-8444-444444444444", nom: "Vendeur", role: "vendeur" as const };
const t = maintenant();

const emb = (o: Partial<Emballage> & Pick<Emballage, "nom">): Emballage => ({
  id: uid(), kind: "bouteille", est_consigne: true, consigne: 0, prix_vente: 0, places: null,
  stock_vide: 0, seuil_alerte: 0, actif: true, updated_at: t, ...o,
});
const GM = emb({ nom: "Bouteille GM 65 cl", consigne: 1000, prix_vente: 1200, stock_vide: 100 });
const CAG = emb({ nom: "Cageot STAR", kind: "cageot", consigne: 8000, prix_vente: 10000, places: 20, stock_vide: 10 });
const PET = emb({ nom: "Jetable", kind: "autre", est_consigne: false });
const THB: Produit = {
  id: uid(), nom: "THB Pilsener", marque: "STAR", format: "GM 65 cl", categorie: "biere",
  prix_detail: 4200, prix_gros: 3900, prix_cageot: 76000, prix_achat: 3600,
  emballage_id: GM.id, cageot_id: CAG.id, par_cageot: 20, stock: 200, seuil_alerte: 40,
  photo: null, actif: true, updated_at: t,
};
const client = (nom: string, solde: number): Client => ({
  id: uid(), nom, telephone: "034 12 345 67", adresse: "Isotry", type: "bar", tarif: "gros",
  nif: "", stat: "", solde, actif: true, updated_at: t,
});
const TSARA = client("Bar Le Tsara", 0);
const RASOA = client("Épicerie Rasoa", 30_000);

const stock = async () => (await db.produits.get(THB.id))!.stock;
const vides = async (e: Emballage) => (await db.emballages.get(e.id))!.stock_vide;
const solde = async (c: Client) => (await db.clients.get(c.id))!.solde;

beforeAll(async () => {
  for (const e of [GM, CAG, PET]) await sauverReference(gerant, "emballages", e);
  await sauverReference(gerant, "produits", THB);
  await sauverReference(gerant, "clients", TSARA);
  await sauverReference(gerant, "clients", RASOA);
  await reprendreCompte(gerant, RASOA.id, { [GM.id]: 40, [CAG.id]: 2 });
});

describe("Une journée au dépôt", () => {
  it("1. Bar Le Tsara : 3 cageots, rapporte 40 vides et 2 cageots, paie 150 000 et prend le reste à crédit", async () => {
    const v = await enregistrerVente(vendeur, {
      client_id: TSARA.id,
      panier: [{ produit_id: THB.id, mode: "cageot", quantite: 3 }],
      saisies: { [GM.id]: { rendus: 40 }, [CAG.id]: { rendus: 2 } },
      remise: 0, recu: 150_000, mode: "especes", autoriserNegatif: false,
    });
    // 3 × 76 000 + (60 GM × 1 000 + 3 cageots × 8 000) − (40 × 1 000 + 2 × 8 000)
    expect(v.total_liquide).toBe(228_000);
    expect(v.consigne).toBe(84_000);
    expect(v.deconsigne).toBe(56_000);
    expect(v.net).toBe(256_000);
    expect(v.reste).toBe(106_000);
    expect(await stock()).toBe(140);
    expect(await vides(GM)).toBe(140);
    expect(await vides(CAG)).toBe(12);
    expect(await solde(TSARA)).toBe(106_000);
    expect(await compteClient(TSARA.id)).toEqual({ [GM.id]: 20, [CAG.id]: 1 });
  });

  it("2. Épicerie Rasoa (doit 30 000) achète 1 cageot et paie aussi sa dette en une fois", async () => {
    const v = await enregistrerVente(vendeur, {
      client_id: RASOA.id,
      panier: [{ produit_id: THB.id, mode: "cageot", quantite: 1 }],
      saisies: { [GM.id]: { rendus: 20 }, [CAG.id]: { rendus: 1 } },
      remise: 0, recu: 106_000, mode: "especes", autoriserNegatif: false, surCompte: true,
    });
    expect(v.net).toBe(76_000); // échange bouteille contre bouteille : liquide seul
    expect(v.paye).toBe(106_000);
    expect(v.reste).toBe(-30_000);
    expect(v.solde_apres).toBe(0);
    expect(libelleReste(v)).toBe("Déduit de la dette");
    expect(await solde(RASOA)).toBe(0);
    expect(await compteClient(RASOA.id)).toEqual({ [GM.id]: 40, [CAG.id]: 2 });
  });

  it("sans « déduire de la dette », l'excédent est rendu en monnaie", () => {
    expect(calculerPaiement(76_000, 106_000, false)).toMatchObject({ paye: 76_000, reste: 0, monnaie: 30_000 });
    // Un passager ne peut jamais mettre d'argent sur un compte.
    expect(calculerPaiement(76_000, 106_000, true, true)).toMatchObject({ paye: 76_000, monnaie: 30_000 });
  });

  it("3. Un passager rapporte 12 bouteilles vides sans rien acheter : consigne remboursée en espèces", async () => {
    const r = await enregistrerRetour(vendeur, {
      client_id: null,
      saisies: [{ emballage_id: GM.id, rendus: 12, achetes: 5 }],
      mode: "especes", autoriserNegatif: false,
    });
    expect(r.client_nom).toBe("Client passager");
    expect(r.net).toBe(12_000);
    expect(r.total_achat).toBe(0); // pas de compte : rien à « acheter »
    expect(r.situation).toEqual({});
    expect(await vides(GM)).toBe(172);
    await expect(
      enregistrerRetour(vendeur, { client_id: null, saisies: [{ emballage_id: GM.id, rendus: 1, achetes: 0 }], mode: "compte", autoriserNegatif: false }),
    ).rejects.toThrow(ErreurMetier);
  });

  it("4. Rasoa rend 36 GM et 2 cageots ; 4 bouteilles cassées. Saisir 10 cassées est plafonné à 4", async () => {
    const r = await enregistrerRetour(vendeur, {
      client_id: RASOA.id,
      saisies: [
        { emballage_id: GM.id, rendus: 36, achetes: 10 },
        { emballage_id: CAG.id, rendus: 2, achetes: 0 },
      ],
      mode: "especes", autoriserNegatif: false,
    });
    expect(r.lignes.find((l) => l.emballage_id === GM.id)!.achetes).toBe(4);
    expect(r.net).toBe(36_000 + 16_000 - 4 * 200);
    expect(await compteClient(RASOA.id)).toEqual({ [GM.id]: 0, [CAG.id]: 0 });
  });

  it("5. La casse ne peut pas rendre le stock négatif", async () => {
    await expect(ajusterStock(vendeur, { cible: "produit", id: THB.id, type: "casse", valeur: 500, note: "" })).rejects.toThrow(/seulement 120/);
    await expect(ajusterStock(gerant, { cible: "emballage", id: CAG.id, type: "ajustement", valeur: -99, note: "" })).rejects.toThrow(ErreurMetier);
    await ajusterStock(vendeur, { cible: "produit", id: THB.id, type: "casse", valeur: 2, note: "Tombé du camion" });
    expect(await stock()).toBe(118);
  });

  it("6. Paiement de dette MVola par Bar Le Tsara", async () => {
    const p = await enregistrerPaiement(vendeur, { client_id: TSARA.id, montant: 50_000, mode: "mvola", note: "" });
    expect(p.solde_apres).toBe(56_000);
  });

  it("7. Clôture de caisse : chaque Ariary est expliqué, par mode de paiement", async () => {
    const c = caisse(await db.ventes.toArray(), await db.paiements.toArray(), await db.retours.toArray(), debutJour());
    expect(c.lignes.especes).toEqual({
      ventes: 150_000 + 76_000,
      dettes: 30_000, // payés avec la facture de Rasoa
      sorties: 12_000 + 51_200, // consigne rendue au passager et à Rasoa
      solde: 192_800,
    });
    expect(c.lignes.mvola).toEqual({ ventes: 0, dettes: 50_000, sorties: 0, solde: 50_000 });
    expect(c.total).toBe(242_800);
  });

  it("8. Toute la journée rejouée sur Supabase donne exactement le même état", async () => {
    const pg = new PGlite();
    await pg.exec(`
      create role authenticated;
      create schema auth;
      create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    `);
    const sql = readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8").replace(/create extension[^;]*;/, "");
    await pg.exec(sql);
    await pg.exec(`insert into auth.users (id, email) values ('${ADMIN}', 'gerant@test.mg')`);
    await pg.exec(`select set_config('app.uid', '${ADMIN}', false)`);
    for (const e of await db.outbox.orderBy("seq").toArray()) {
      const r = await pg.query<{ r: { statut: string } }>("select appliquer_operation($1::jsonb) as r", [JSON.stringify(e.op)]);
      expect(r.rows[0].r.statut).toBe("appliquee");
    }
    const q = async (s: string) => (await pg.query<{ v: number }>(s)).rows[0].v;
    expect(await q(`select stock as v from produits where id = '${THB.id}'`)).toBe(await stock());
    expect(await q(`select stock_vide as v from emballages where id = '${GM.id}'`)).toBe(await vides(GM));
    expect(await q(`select solde as v from clients where id = '${TSARA.id}'`)).toBe(56_000);
    expect(await q(`select solde as v from clients where id = '${RASOA.id}'`)).toBe(0);
    expect(await q(`select count(*)::int as v from retours where client_id is null`)).toBe(1);
  });
});

describe("Retour : règles de plafonnement", () => {
  const e = new Map([[GM.id, GM]]);
  it("acheter des emballages que le client ne détient pas est impossible", () => {
    const r = calculerRetour([{ emballage_id: GM.id, rendus: 0, achetes: 5 }], e, {});
    expect(r.lignes).toHaveLength(0);
    expect(r.net).toBe(0);
  });
  it("rendre plus que dû reste possible, avec confirmation", () => {
    const r = calculerRetour([{ emballage_id: GM.id, rendus: 8, achetes: 3 }], e, { [GM.id]: 6 });
    expect(r.lignes[0]).toMatchObject({ rendus: 8, achetes: 0 });
    expect(r.depassements[0]).toMatchObject({ detenu: 6, apres: -2 });
  });
});

describe("Numéros WhatsApp malgaches", () => {
  it.each([
    ["034 12 345 67", "261341234567"],
    ["+261 34 12 345 67", "261341234567"],
    ["00261 32 45 678 90", "261324567890"],
    ["33 98 765 43", "261339876543"],
    ["", ""],
  ])("%s → %s", (tel, attendu) => {
    expect(numeroWhatsApp(tel)).toBe(attendu);
  });
});
