// Moteur de calcul : fonctions pures, sans accès à la base.
// Toutes les règles métier de consigne sont ici et testées dans calc.test.ts.

import type {
  Emballage,
  LigneEmballage,
  Produit,
  ReceptionLigne,
  Tarif,
  VenteLigne,
} from "./types";

export interface ArticlePanier {
  produit_id: string;
  mode: "unite" | "cageot";
  quantite: number;
}

export interface SaisieEmballage {
  /** Correction manuelle du nombre d'emballages sortis (sinon calcul auto). */
  sortis?: number;
  /** Emballages que le client achète définitivement au lieu de les consigner. */
  achetes?: number;
  /** Vides rapportés maintenant, en échange. */
  rendus?: number;
}

export interface EntreeVente {
  panier: ArticlePanier[];
  produits: Map<string, Produit>;
  emballages: Map<string, Emballage>;
  tarif: Tarif;
  remise?: number;
  saisies?: Record<string, SaisieEmballage>;
  /** Compte emballage actuel du client (null = client passager). */
  compte?: Record<string, number> | null;
}

export interface Depassement {
  emballage_id: string;
  nom: string;
  detenu: number;
  apres: number;
}

export interface ResultatVente {
  lignes: VenteLigne[];
  emballages: (LigneEmballage & { sortis_auto: number })[];
  total_liquide: number;
  remise: number;
  consigne: number;
  emballages_achetes: number;
  deconsigne: number;
  consigne_nette: number;
  net: number;
  situation: Record<string, number>;
  depassements: Depassement[];
  unites_par_produit: Record<string, number>;
}

export const prixUnitaire = (p: Produit, tarif: Tarif) =>
  tarif === "gros" ? p.prix_gros : p.prix_detail;

/** Emballages consignés générés par une ligne du panier. */
export function emballagesDeLigne(
  p: Produit,
  mode: "unite" | "cageot",
  quantite: number,
  emballages: Map<string, Emballage>,
): Record<string, number> {
  const res: Record<string, number> = {};
  const unites = mode === "cageot" ? quantite * p.par_cageot : quantite;
  const b = p.emballage_id ? emballages.get(p.emballage_id) : undefined;
  if (b?.est_consigne) res[b.id] = (res[b.id] ?? 0) + unites;
  const c = p.cageot_id ? emballages.get(p.cageot_id) : undefined;
  if (mode === "cageot" && c?.est_consigne) res[c.id] = (res[c.id] ?? 0) + quantite;
  return res;
}

export function calculerVente(e: EntreeVente): ResultatVente {
  const lignes: VenteLigne[] = [];
  const auto: Record<string, number> = {};
  const unitesParProduit: Record<string, number> = {};

  for (const a of e.panier) {
    if (a.quantite <= 0) continue;
    const p = e.produits.get(a.produit_id);
    if (!p) continue;
    const unites = a.mode === "cageot" ? a.quantite * p.par_cageot : a.quantite;
    const pu = a.mode === "cageot" ? p.prix_cageot : prixUnitaire(p, e.tarif);
    lignes.push({
      produit_id: p.id,
      designation: `${p.nom} ${p.format}`.trim(),
      mode: a.mode,
      quantite: a.quantite,
      unites,
      prix_unitaire: pu,
      total: pu * a.quantite,
      cout: p.prix_achat * unites,
    });
    unitesParProduit[p.id] = (unitesParProduit[p.id] ?? 0) + unites;
    for (const [id, n] of Object.entries(emballagesDeLigne(p, a.mode, a.quantite, e.emballages))) {
      auto[id] = (auto[id] ?? 0) + n;
    }
  }

  const ids = new Set([...Object.keys(auto), ...Object.keys(e.saisies ?? {})]);
  const lignesEmb: ResultatVente["emballages"] = [];
  const situation: Record<string, number> = { ...(e.compte ?? {}) };
  const depassements: Depassement[] = [];
  let consigne = 0;
  let achetesTotal = 0;
  let deconsigne = 0;

  for (const id of ids) {
    const emb = e.emballages.get(id);
    // Les emballages jetables ne sont jamais consignés ni suivis.
    if (!emb || !emb.est_consigne) continue;
    const s = e.saisies?.[id] ?? {};
    const sortisAuto = auto[id] ?? 0;
    const sortis = Math.max(0, s.sortis ?? sortisAuto);
    const achetes = Math.min(Math.max(0, s.achetes ?? 0), sortis);
    const rendus = Math.max(0, s.rendus ?? 0);
    if (sortis === 0 && rendus === 0 && sortisAuto === 0) continue;

    const consignes = sortis - achetes;
    const mConsigne = consignes * emb.consigne;
    const mAchat = achetes * emb.prix_vente;
    const mRendu = rendus * emb.consigne;
    consigne += mConsigne;
    achetesTotal += mAchat;
    deconsigne += mRendu;

    lignesEmb.push({
      emballage_id: id,
      nom: emb.nom,
      consigne_unitaire: emb.consigne,
      prix_vente: emb.prix_vente,
      sortis,
      sortis_auto: sortisAuto,
      achetes,
      rendus,
      montant: mConsigne + mAchat - mRendu,
    });

    const detenu = e.compte?.[id] ?? 0;
    const apres = detenu + consignes - rendus;
    situation[id] = apres;
    if (apres < 0) depassements.push({ emballage_id: id, nom: emb.nom, detenu, apres });
  }

  const total_liquide = lignes.reduce((t, l) => t + l.total, 0);
  const remise = Math.min(Math.max(0, Math.round(e.remise ?? 0)), total_liquide);
  const consigne_nette = consigne + achetesTotal - deconsigne;
  return {
    lignes,
    emballages: lignesEmb,
    total_liquide,
    remise,
    consigne,
    emballages_achetes: achetesTotal,
    deconsigne,
    consigne_nette,
    net: total_liquide - remise + consigne_nette,
    situation,
    depassements,
    unites_par_produit: unitesParProduit,
  };
}

// ---------------------------------------------------------------------
// Paiement d'une vente
// ---------------------------------------------------------------------

export interface ResultatPaiement {
  paye: number; // montant réellement encaissé (> 0) ou remboursé (< 0)
  reste: number; // ajouté au solde (dette) du client
  monnaie: number; // monnaie à rendre en espèces
  erreur: string | null;
}

/**
 * @param recu montant remis par le client (ou remboursé si net < 0)
 * @param passager un client passager ne peut pas partir à crédit
 * @param surCompte client enregistré : l'excédent versé au-delà du net n'est pas
 *   rendu en monnaie mais déduit de sa dette (ou mis en avoir).
 */
export function calculerPaiement(net: number, recu: number, passager: boolean, surCompte = false): ResultatPaiement {
  if (net >= 0) {
    if (surCompte && !passager) {
      const paye = Math.max(0, recu);
      return { paye, reste: net - paye, monnaie: 0, erreur: null };
    }
    const paye = Math.min(Math.max(0, recu), net);
    const monnaie = Math.max(0, recu - net);
    const reste = net - paye;
    return {
      paye,
      reste,
      monnaie,
      erreur: passager && reste > 0 ? "Un client passager doit payer la totalité." : null,
    };
  }
  // net < 0 : on doit de l'argent au client (plus de vides rendus que consignés).
  const aRendre = -net;
  const rembourse = Math.min(Math.max(0, recu), aRendre);
  const reste = rembourse - aRendre; // non remboursé => avoir (solde négatif)
  return {
    paye: 0 - rembourse || 0,
    reste,
    monnaie: 0,
    erreur: passager && reste < 0 ? "Un client passager doit être remboursé en espèces." : null,
  };
}

// ---------------------------------------------------------------------
// Retour d'emballages (déconsignation)
// ---------------------------------------------------------------------

export interface SaisieRetour {
  emballage_id: string;
  rendus: number; // rapportés en bon état
  achetes: number; // cassés / manquants / gardés : achetés définitivement
}

export interface ResultatRetour {
  lignes: LigneEmballage[];
  total_rembourse: number;
  total_achat: number;
  net: number; // > 0 : on rembourse le client ; < 0 : le client paie
  situation: Record<string, number>;
  depassements: Depassement[];
}

/**
 * Le client a déjà versé la consigne de chaque emballage qu'il détient.
 * - Rendu : on lui rembourse la consigne.
 * - Acheté (cassé, perdu ou gardé) : il paie le prix de l'emballage, moins
 *   la consigne déjà versée qui est conservée. L'emballage sort du compte
 *   et ne sera plus jamais remboursé.
 */
export function calculerRetour(
  saisies: SaisieRetour[],
  emballages: Map<string, Emballage>,
  compte: Record<string, number>,
  passager = false,
): ResultatRetour {
  const lignes: LigneEmballage[] = [];
  const situation: Record<string, number> = passager ? {} : { ...compte };
  const depassements: Depassement[] = [];
  let total_rembourse = 0;
  let total_achat = 0;

  for (const s of saisies) {
    const emb = emballages.get(s.emballage_id);
    if (!emb || !emb.est_consigne) continue;
    const rendus = Math.max(0, s.rendus);
    const detenu = passager ? 0 : compte[emb.id] ?? 0;
    // On ne peut « acheter » (casse, perte) que des emballages que le client détient
    // encore : sa consigne a été versée. Un passager n'a pas de compte : rien à acheter.
    const achetes = Math.min(Math.max(0, s.achetes), Math.max(0, detenu - rendus));
    if (rendus === 0 && achetes === 0) continue;
    const rembourse = rendus * emb.consigne;
    const achat = achetes * (emb.prix_vente - emb.consigne);
    total_rembourse += rembourse;
    total_achat += achat;
    lignes.push({
      emballage_id: emb.id,
      nom: emb.nom,
      consigne_unitaire: emb.consigne,
      prix_vente: emb.prix_vente,
      sortis: 0,
      achetes,
      rendus,
      montant: achat - rembourse,
    });
    if (passager) continue;
    const apres = detenu - rendus - achetes;
    situation[emb.id] = apres;
    if (apres < 0) depassements.push({ emballage_id: emb.id, nom: emb.nom, detenu, apres });
  }

  return {
    lignes,
    total_rembourse,
    total_achat,
    net: total_rembourse - total_achat,
    situation,
    depassements,
  };
}

// ---------------------------------------------------------------------
// Réception fournisseur
// ---------------------------------------------------------------------

export interface SaisieReception {
  produit_id: string;
  cageots: number;
  unites: number; // unités en plus des cageots complets
  prix_achat?: number;
}

export function calculerReception(
  saisies: SaisieReception[],
  produits: Map<string, Produit>,
  emballages: Map<string, Emballage>,
  videsRendus: Record<string, number>,
) {
  const lignes: ReceptionLigne[] = [];
  const recus: Record<string, number> = {};
  for (const s of saisies) {
    const p = produits.get(s.produit_id);
    if (!p) continue;
    const unites = s.cageots * p.par_cageot + s.unites;
    if (unites <= 0) continue;
    const pa = s.prix_achat ?? p.prix_achat;
    lignes.push({
      produit_id: p.id,
      designation: `${p.nom} ${p.format}`.trim(),
      unites,
      cageots: s.cageots,
      prix_achat: pa,
      total: pa * unites,
    });
    for (const [id, n] of Object.entries(emballagesDeLigne(p, "unite", unites, emballages)))
      recus[id] = (recus[id] ?? 0) + n;
    const c = p.cageot_id ? emballages.get(p.cageot_id) : undefined;
    if (c?.est_consigne && s.cageots > 0) recus[c.id] = (recus[c.id] ?? 0) + s.cageots;
  }
  const ids = new Set([...Object.keys(recus), ...Object.keys(videsRendus)]);
  const lignesEmb: LigneEmballage[] = [];
  let consigne_nette = 0;
  for (const id of ids) {
    const emb = emballages.get(id);
    if (!emb?.est_consigne) continue;
    const sortis = recus[id] ?? 0;
    const rendus = Math.max(0, videsRendus[id] ?? 0);
    if (!sortis && !rendus) continue;
    const montant = (sortis - rendus) * emb.consigne;
    consigne_nette += montant;
    lignesEmb.push({
      emballage_id: id,
      nom: emb.nom,
      consigne_unitaire: emb.consigne,
      prix_vente: emb.prix_vente,
      sortis,
      achetes: 0,
      rendus,
      montant,
    });
  }
  const total_achat = lignes.reduce((t, l) => t + l.total, 0);
  return { lignes, emballages: lignesEmb, total_achat, consigne_nette, total: total_achat + consigne_nette };
}

/** Texte « Vous détenez encore : 40 bouteilles GM, 2 cageots ». */
export function texteSituation(
  situation: Record<string, number>,
  emballages: Map<string, Emballage>,
): string {
  const parts = Object.entries(situation)
    .filter(([id, q]) => q !== 0 && emballages.get(id)?.est_consigne)
    .map(([id, q]) => `${q} × ${emballages.get(id)!.nom}`);
  return parts.length ? `Vous détenez encore : ${parts.join(", ")}` : "Aucun emballage en votre possession.";
}

export function valeurCompte(compte: Record<string, number>, emballages: Map<string, Emballage>) {
  return Object.entries(compte).reduce((t, [id, q]) => {
    const e = emballages.get(id);
    return e?.est_consigne ? t + q * e.consigne : t;
  }, 0);
}
