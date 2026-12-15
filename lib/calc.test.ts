import { describe, expect, it } from "vitest";
import {
  calculerPaiement,
  calculerReception,
  calculerRetour,
  calculerVente,
  texteSituation,
  valeurCompte,
} from "./calc";
import { ar, montantEnLettres } from "./money";
import type { Emballage, Produit } from "./types";

const now = "2026-12-05T10:00:00Z";
const emb = (o: Partial<Emballage> & Pick<Emballage, "id" | "nom">): Emballage => ({
  kind: "bouteille", est_consigne: true, consigne: 0, prix_vente: 0, places: null,
  stock_vide: 0, seuil_alerte: 0, actif: true, updated_at: now, ...o,
});
const GM = emb({ id: "gm", nom: "Bouteille GM 65 cl", consigne: 1000, prix_vente: 1200 });
const PM = emb({ id: "pm", nom: "Bouteille PM 33 cl", consigne: 600, prix_vente: 800 });
const CAG = emb({ id: "cag", nom: "Cageot", kind: "cageot", consigne: 8000, prix_vente: 10000, places: 20 });
const PET = emb({ id: "pet", nom: "Plastique PET", kind: "autre", est_consigne: false });
const emballages = new Map([GM, PM, CAG, PET].map((e) => [e.id, e]));

const prod = (o: Partial<Produit> & Pick<Produit, "id" | "nom">): Produit => ({
  marque: "", format: "", categorie: "biere", prix_detail: 0, prix_gros: 0, prix_cageot: 0,
  prix_achat: 0, emballage_id: null, cageot_id: null, par_cageot: 1, stock: 100,
  seuil_alerte: 0, photo: null, actif: true, updated_at: now, ...o,
});
const THB = prod({
  id: "thb", nom: "THB Pilsener", format: "GM 65 cl", prix_detail: 4000, prix_gros: 3700,
  prix_cageot: 72000, prix_achat: 3400, emballage_id: "gm", cageot_id: "cag", par_cageot: 20,
});
const COCA_PET = prod({
  id: "coca", nom: "Coca-Cola", format: "1,5 L", categorie: "soda", prix_detail: 4500,
  prix_gros: 4200, prix_cageot: 25200, emballage_id: "pet", par_cageot: 6,
});
const produits = new Map([THB, COCA_PET].map((p) => [p.id, p]));

describe("Vente", () => {
  it("2 cageots de THB GM avec 30 vides GM et 1 cageot rapportés", () => {
    const r = calculerVente({
      panier: [{ produit_id: "thb", mode: "cageot", quantite: 2 }],
      produits, emballages, tarif: "gros",
      saisies: { gm: { rendus: 30 }, cag: { rendus: 1 } },
      compte: {},
    });
    expect(r.total_liquide).toBe(144_000); // 2 × 72 000
    const gm = r.emballages.find((l) => l.emballage_id === "gm")!;
    const cag = r.emballages.find((l) => l.emballage_id === "cag")!;
    expect(gm.sortis).toBe(40); // 2 cageots × 20 bouteilles
    expect(cag.sortis).toBe(2);
    expect(r.consigne).toBe(56_000); // 40 × 1 000 + 2 × 8 000
    expect(r.deconsigne).toBe(38_000); // 30 × 1 000 + 1 × 8 000
    expect(r.consigne_nette).toBe(18_000); // (40−30)×1 000 + (2−1)×8 000
    expect(r.net).toBe(162_000);
    expect(r.situation).toEqual({ gm: 10, cag: 1 });
    expect(r.depassements).toHaveLength(0);
  });

  it("vente à l'unité : prix détail ou gros selon le client, pas de cageot", () => {
    const detail = calculerVente({
      panier: [{ produit_id: "thb", mode: "unite", quantite: 3 }],
      produits, emballages, tarif: "detail", compte: null,
    });
    expect(detail.total_liquide).toBe(12_000);
    expect(detail.emballages.map((e) => [e.emballage_id, e.sortis])).toEqual([["gm", 3]]);
    expect(detail.net).toBe(15_000); // 12 000 + 3 × 1 000
    const gros = calculerVente({
      panier: [{ produit_id: "thb", mode: "unite", quantite: 3 }],
      produits, emballages, tarif: "gros", compte: null,
    });
    expect(gros.total_liquide).toBe(11_100);
  });

  it("emballage jetable : seul le liquide est facturé et rien n'est suivi", () => {
    const r = calculerVente({
      panier: [{ produit_id: "coca", mode: "cageot", quantite: 2 }],
      produits, emballages, tarif: "gros", compte: {},
      saisies: { pet: { rendus: 5 } },
    });
    expect(r.total_liquide).toBe(50_400);
    expect(r.emballages).toHaveLength(0);
    expect(r.consigne_nette).toBe(0);
    expect(r.net).toBe(50_400);
    expect(r.situation).toEqual({});
  });

  it("échange bouteille contre bouteille : consigne nette nulle", () => {
    const r = calculerVente({
      panier: [{ produit_id: "thb", mode: "unite", quantite: 12 }],
      produits, emballages, tarif: "gros", compte: { gm: 12 },
      saisies: { gm: { rendus: 12 } },
    });
    expect(r.consigne_nette).toBe(0);
    expect(r.net).toBe(12 * 3700);
    expect(r.situation.gm).toBe(12);
  });

  it("le compte ne peut pas devenir négatif sans confirmation", () => {
    const r = calculerVente({
      panier: [{ produit_id: "thb", mode: "unite", quantite: 2 }],
      produits, emballages, tarif: "gros", compte: { gm: 5 },
      saisies: { gm: { rendus: 10 } },
    });
    // 5 détenues + 2 sorties − 10 rendues = −3
    expect(r.depassements).toEqual([{ emballage_id: "gm", nom: GM.nom, detenu: 5, apres: -3 }]);
    expect(r.net).toBe(7400 + 2000 - 10_000); // −600 : on doit 600 Ar au client
  });

  it("emballages achetés définitivement : prix de vente, hors compte", () => {
    const r = calculerVente({
      panier: [{ produit_id: "thb", mode: "cageot", quantite: 1 }],
      produits, emballages, tarif: "gros", compte: {},
      saisies: { cag: { achetes: 1 } },
    });
    expect(r.consigne).toBe(20_000); // 20 bouteilles consignées, le cageot est acheté
    expect(r.emballages_achetes).toBe(10_000);
    expect(r.net).toBe(72_000 + 20_000 + 10_000);
    expect(r.situation).toEqual({ gm: 20, cag: 0 });
  });

  it("remise plafonnée au total liquide", () => {
    const r = calculerVente({
      panier: [{ produit_id: "thb", mode: "unite", quantite: 1 }],
      produits, emballages, tarif: "detail", remise: 999_999, compte: null,
    });
    expect(r.remise).toBe(4000);
    expect(r.net).toBe(1000); // il reste la consigne
  });

  it("correction manuelle des emballages sortis", () => {
    const r = calculerVente({
      panier: [{ produit_id: "thb", mode: "unite", quantite: 20 }],
      produits, emballages, tarif: "gros", compte: {},
      saisies: { cag: { sortis: 1 } }, // le client emporte un cageot pour ses 20 bouteilles
    });
    expect(r.consigne).toBe(20_000 + 8_000);
  });
});

describe("Paiement", () => {
  it("paiement partiel : le reste va en dette", () => {
    expect(calculerPaiement(162_000, 100_000, false)).toEqual({
      paye: 100_000, reste: 62_000, monnaie: 0, erreur: null,
    });
  });
  it("espèces : monnaie à rendre", () => {
    expect(calculerPaiement(162_000, 170_000, true)).toMatchObject({ paye: 162_000, reste: 0, monnaie: 8_000 });
  });
  it("client passager : pas de crédit", () => {
    expect(calculerPaiement(50_000, 20_000, true).erreur).toBeTruthy();
  });
  it("net négatif : remboursement ou avoir", () => {
    expect(calculerPaiement(-600, 600, false)).toEqual({ paye: -600, reste: 0, monnaie: 0, erreur: null });
    expect(calculerPaiement(-600, 0, false)).toEqual({ paye: 0, reste: -600, monnaie: 0, erreur: null });
  });
});

describe("Retour d'emballages", () => {
  it("36 GM rendus, 4 cassés, 2 cageots rendus", () => {
    const r = calculerRetour(
      [
        { emballage_id: "gm", rendus: 36, achetes: 4 },
        { emballage_id: "cag", rendus: 2, achetes: 0 },
      ],
      emballages,
      { gm: 40, cag: 2 },
    );
    expect(r.total_rembourse).toBe(52_000); // 36 × 1 000 + 2 × 8 000
    expect(r.total_achat).toBe(800); // 4 × (1 200 − 1 000 déjà versés)
    expect(r.net).toBe(51_200);
    expect(r.situation).toEqual({ gm: 0, cag: 0 });
    expect(r.depassements).toHaveLength(0);
  });

  it("acheter définitivement les emballages gardés", () => {
    const r = calculerRetour([{ emballage_id: "cag", rendus: 0, achetes: 3 }], emballages, { cag: 3 });
    expect(r.net).toBe(-6_000); // le client paie 3 × (10 000 − 8 000)
    expect(r.situation.cag).toBe(0);
  });

  it("rapporter plus que dû = dépassement à confirmer", () => {
    const r = calculerRetour([{ emballage_id: "pm", rendus: 30, achetes: 0 }], emballages, { pm: 24 });
    expect(r.depassements[0]).toMatchObject({ detenu: 24, apres: -6 });
  });

  it("les jetables sont ignorés", () => {
    const r = calculerRetour([{ emballage_id: "pet", rendus: 10, achetes: 0 }], emballages, {});
    expect(r.lignes).toHaveLength(0);
    expect(r.net).toBe(0);
  });
});

describe("Réception fournisseur", () => {
  it("10 cageots THB reçus, 150 vides GM et 8 cageots renvoyés", () => {
    const r = calculerReception(
      [{ produit_id: "thb", cageots: 10, unites: 0 }],
      produits, emballages, { gm: 150, cag: 8 },
    );
    expect(r.total_achat).toBe(200 * 3400);
    expect(r.consigne_nette).toBe((200 - 150) * 1000 + (10 - 8) * 8000);
    expect(r.total).toBe(680_000 + 66_000);
  });
});

describe("Situation et valeur du compte", () => {
  it("texte et valeur", () => {
    expect(texteSituation({ gm: 40, cag: 2 }, emballages)).toBe(
      "Vous détenez encore : 40 × Bouteille GM 65 cl, 2 × Cageot",
    );
    expect(valeurCompte({ gm: 40, cag: 2, pet: 9 }, emballages)).toBe(56_000);
  });
});

describe("Ariary", () => {
  it("formatage", () => {
    expect(ar(12500)).toBe("12 500 Ar");
    expect(ar(1_250_000, " ")).toBe("1 250 000 Ar");
    expect(ar(0, " ")).toBe("0 Ar");
  });
  it.each([
    [125_000, "Cent vingt-cinq mille Ariary"],
    [1, "Un Ariary"],
    [21, "Vingt et un Ariary"],
    [71, "Soixante et onze Ariary"],
    [80, "Quatre-vingts Ariary"],
    [81, "Quatre-vingt-un Ariary"],
    [91, "Quatre-vingt-onze Ariary"],
    [200, "Deux cents Ariary"],
    [201, "Deux cent un Ariary"],
    [1000, "Mille Ariary"],
    [80_000, "Quatre-vingt mille Ariary"],
    [200_000, "Deux cent mille Ariary"],
    [162_000, "Cent soixante-deux mille Ariary"],
    [2_000_000, "Deux millions d'Ariary"],
    [1_000_000, "Un million d'Ariary"],
    [1_250_300, "Un million deux cent cinquante mille trois cents Ariary"],
    [300_000_000, "Trois cents millions d'Ariary"],
    [1_000_000_000, "Un milliard d'Ariary"],
    [51_200, "Cinquante et un mille deux cents Ariary"],
  ])("%i → %s", (n, txt) => {
    expect(montantEnLettres(n)).toBe(txt);
  });
});
