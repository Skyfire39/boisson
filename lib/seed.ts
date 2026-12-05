// Données de démonstration : 10 boissons malgaches courantes, 4 types
// d'emballage, 5 clients, 1 fournisseur et trois semaines de ventes.
// Tout passe par les opérations normales : stocks et comptes restent cohérents.

import { db, maintenant, uid } from "./db";
import {
  enregistrerPaiement,
  enregistrerRetour,
  enregistrerVente,
  reprendreCompte,
  sauverReference,
  type Acteur,
} from "./ops";
import type { Categorie, Client, Emballage, Produit, TypeClient } from "./types";

export async function chargerDemo(acteur: Acteur) {
  const t = maintenant();
  const emb = (o: Omit<Emballage, "id" | "actif" | "updated_at">): Emballage => ({
    id: uid(), actif: true, updated_at: t, ...o,
  });
  const GM = emb({ nom: "Bouteille verre GM 65 cl", kind: "bouteille", est_consigne: true, consigne: 1000, prix_vente: 1200, places: null, stock_vide: 120, seuil_alerte: 60 });
  const PM = emb({ nom: "Bouteille verre PM 30/33 cl", kind: "bouteille", est_consigne: true, consigne: 600, prix_vente: 800, places: null, stock_vide: 96, seuil_alerte: 48 });
  const CAG = emb({ nom: "Cageot plastique", kind: "cageot", est_consigne: true, consigne: 8000, prix_vente: 10000, places: 24, stock_vide: 15, seuil_alerte: 5 });
  const JET = emb({ nom: "Jetable (canette, PET, tetra)", kind: "autre", est_consigne: false, consigne: 0, prix_vente: 0, places: null, stock_vide: 0, seuil_alerte: 0 });
  for (const e of [GM, PM, CAG, JET]) await sauverReference(acteur, "emballages", e);

  const prod = (
    nom: string, marque: string, format: string, categorie: Categorie,
    detail: number, gros: number, cageot: number, achat: number,
    emballage: Emballage, avecCageot: boolean, parCageot: number, stock: number, seuil: number,
  ): Produit => ({
    id: uid(), nom, marque, format, categorie, prix_detail: detail, prix_gros: gros,
    prix_cageot: cageot, prix_achat: achat, emballage_id: emballage.id,
    cageot_id: avecCageot ? CAG.id : null, par_cageot: parCageot, stock, seuil_alerte: seuil,
    photo: null, actif: true, updated_at: t,
  });
  const produits = [
    prod("THB Pilsener", "Brasseries STAR", "GM 65 cl", "biere", 4200, 3900, 76000, 3600, GM, true, 20, 800, 100),
    prod("Gold Blonde", "Brasseries STAR", "GM 65 cl", "biere", 4400, 4100, 80000, 3800, GM, true, 20, 240, 60),
    prod("THB Pilsener", "Brasseries STAR", "PM 33 cl", "biere", 2800, 2500, 58000, 2300, PM, true, 24, 288, 72),
    prod("Coca-Cola", "STAR / Coca-Cola", "PM 30 cl verre", "soda", 1500, 1300, 30000, 1150, PM, true, 24, 600, 72),
    prod("Fanta Orange", "STAR / Coca-Cola", "PM 30 cl verre", "soda", 1500, 1300, 30000, 1150, PM, true, 24, 480, 48),
    prod("Bonbon Anglais", "Brasseries STAR", "PM 30 cl verre", "soda", 1500, 1300, 30000, 1150, PM, true, 24, 30, 48),
    prod("Coca-Cola", "STAR / Coca-Cola", "1,5 L PET", "soda", 5000, 4600, 27000, 4300, JET, false, 6, 120, 24),
    prod("Eau Vive", "Brasseries STAR", "1,5 L PET", "eau", 2000, 1700, 9900, 1500, JET, false, 6, 180, 36),
    prod("Jus de litchi", "Production locale", "1 L tetra", "jus", 4500, 4000, 46000, 3500, JET, false, 12, 60, 12),
    prod("Rhum Dzama Cuvée Noire", "Dzama", "70 cl", "spiritueux", 38000, 35000, 204000, 32000, JET, false, 6, 24, 6),
  ];
  for (const p of produits) await sauverReference(acteur, "produits", p);

  await sauverReference(acteur, "fournisseurs", { id: uid(), nom: "Brasseries STAR", telephone: "020 22 000 00", updated_at: t });

  const cli = (nom: string, telephone: string, adresse: string, type: TypeClient, solde: number): Client => ({
    id: uid(), nom, telephone, adresse, type, tarif: type === "particulier" ? "detail" : "gros",
    nif: "", stat: "", solde, actif: true, updated_at: t,
  });
  const clients = [
    cli("Épicerie Rasoa", "034 12 345 67", "Analakely", "epicerie", 25000),
    cli("Bar Le Tsara", "032 45 678 90", "Isotry", "bar", 0),
    cli("Hôtel Ravinala", "033 98 765 43", "Antaninarenina", "hotel", -10000),
    cli("Rakoto Jean", "034 55 111 22", "Ambohipo", "particulier", 0),
    cli("Épicerie Chez Fara", "038 76 543 21", "67 Ha", "epicerie", 48500),
  ];
  clients[2].nif = "4001234567";
  clients[2].stat = "55101 11 2015 0 01234";
  for (const c of clients) await sauverReference(acteur, "clients", c);

  // Reprise des comptes emballages existants
  await reprendreCompte(acteur, clients[0].id, { [GM.id]: 40, [CAG.id]: 2 });
  await reprendreCompte(acteur, clients[1].id, { [GM.id]: 60, [PM.id]: 48, [CAG.id]: 5 });
  await reprendreCompte(acteur, clients[2].id, { [PM.id]: 24, [CAG.id]: 1 });
  await reprendreCompte(acteur, clients[3].id, { [GM.id]: 6 });
  await reprendreCompte(acteur, clients[4].id, { [GM.id]: 20, [PM.id]: 24, [CAG.id]: 2 });

  // Historique : ventes sur les 21 derniers jours (générateur déterministe)
  let graine = 7;
  const alea = (n: number) => {
    graine = (graine * 9301 + 49297) % 233280;
    return Math.floor((graine / 233280) * n);
  };
  const modes = ["especes", "especes", "mvola", "orange", "airtel"] as const;
  for (let jour = 21; jour >= 0; jour--) {
    const nb = 1 + alea(3);
    for (let k = 0; k < nb; k++) {
      const date = new Date();
      date.setDate(date.getDate() - jour);
      date.setHours(8 + alea(10), alea(60), 0, 0);
      if (date > new Date()) date.setTime(Date.now() - 60_000 * (k + 1));
      const client = alea(5) === 0 ? null : clients[alea(5)];
      const p = produits[alea(6)];
      const cageot = client && client.type !== "particulier" && p.cageot_id !== null;
      const panier = [{ produit_id: p.id, mode: cageot ? ("cageot" as const) : ("unite" as const), quantite: cageot ? 1 + alea(2) : 2 + alea(10) }];
      if (alea(2)) panier.push({ produit_id: produits[6 + alea(4)].id, mode: "unite", quantite: 1 + alea(6) });
      const saisies: Record<string, { rendus: number }> = {};
      if (client && p.emballage_id) saisies[p.emballage_id] = { rendus: alea(cageot ? 20 : 6) };
      try {
        await enregistrerVente(acteur, {
          client_id: client?.id ?? null, panier, saisies, remise: 0,
          recu: client && alea(4) === 0 ? 0 : 10_000_000,
          mode: client && alea(4) === 0 ? "credit" : modes[alea(5)],
          autoriserNegatif: false, date,
        });
      } catch {
        /* stock insuffisant ou compte : on ignore cette vente de démo */
      }
    }
  }
  await enregistrerRetour(acteur, {
    client_id: clients[1].id,
    saisies: [{ emballage_id: GM.id, rendus: 18, achetes: 2 }],
    mode: "especes", autoriserNegatif: false,
  });
  await enregistrerPaiement(acteur, { client_id: clients[4].id, montant: 20000, mode: "mvola", note: "Acompte" });

  if (!(await db.entreprise.get("entreprise"))) {
    await sauverReference(acteur, "entreprise", {
      id: "entreprise", nom: "Dépôt de Boissons Fanantenana", adresse: "Lot II J 45, Analakely, Antananarivo 101",
      telephone: "034 00 000 00", email: "", nif: "3000000000", stat: "46341 11 2020 0 00000",
      rcs: "2020 B 00000", logo: null,
      pied_facture: "Merci de votre confiance. Les emballages consignés restent la propriété du dépôt.",
      updated_at: t,
    });
  }
}
