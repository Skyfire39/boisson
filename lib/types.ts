// Modèle de données partagé entre IndexedDB (local) et Supabase (PostgreSQL).
// Tous les montants sont des entiers en Ariary (pas de décimales).

export type Role = "admin" | "vendeur";

export interface Utilisateur {
  id: string;
  nom: string;
  role: Role;
  pin?: string; // uniquement en mode local
  actif: boolean;
  updated_at: string;
}

export type TypeEmballageKind = "bouteille" | "cageot" | "fut" | "bonbonne" | "autre";

export interface Emballage {
  id: string;
  nom: string;
  kind: TypeEmballageKind;
  est_consigne: boolean; // false = jetable (canette, PET…), jamais suivi
  consigne: number; // montant de la consigne à l'unité
  prix_vente: number; // prix si l'emballage est acheté définitivement
  places: number | null; // nombre de places pour un cageot
  stock_vide: number; // emballages vides en magasin
  seuil_alerte: number;
  actif: boolean;
  updated_at: string;
}

export type Categorie = "biere" | "soda" | "eau" | "jus" | "vin" | "spiritueux";

export interface Produit {
  id: string;
  nom: string;
  marque: string;
  format: string; // ex. « GM 65 cl »
  categorie: Categorie;
  prix_detail: number; // prix unitaire détaillant
  prix_gros: number; // prix unitaire grossiste
  prix_cageot: number; // prix du cageot / pack complet (liquide seul)
  prix_achat: number; // coût unitaire (visible par l'admin uniquement)
  emballage_id: string | null; // bouteille / canette (consignée ou jetable)
  cageot_id: string | null; // cageot / casier (null si pack jetable)
  par_cageot: number; // unités par cageot / pack
  stock: number; // unités pleines en magasin
  seuil_alerte: number; // en unités
  photo: string | null;
  actif: boolean;
  updated_at: string;
}

export type TypeClient = "epicerie" | "bar" | "hotel" | "particulier" | "autre";
export type Tarif = "detail" | "gros";

export interface Client {
  id: string;
  nom: string;
  telephone: string;
  adresse: string;
  type: TypeClient;
  tarif: Tarif;
  nif: string;
  stat: string;
  solde: number; // > 0 : le client nous doit ; < 0 : avoir du client
  actif: boolean;
  updated_at: string;
}

export interface CompteEmballage {
  client_id: string;
  emballage_id: string;
  quantite: number; // emballages détenus par le client
  updated_at: string;
}

export interface Fournisseur {
  id: string;
  nom: string;
  telephone: string;
  updated_at: string;
}

export interface CompteFournisseur {
  fournisseur_id: string;
  emballage_id: string;
  quantite: number; // emballages du fournisseur que nous détenons
  updated_at: string;
}

export type ModePaiement = "especes" | "mvola" | "orange" | "airtel" | "credit";

export interface VenteLigne {
  produit_id: string;
  designation: string;
  mode: "unite" | "cageot";
  quantite: number; // en unités ou en cageots selon le mode
  unites: number; // nombre de bouteilles / unités réellement sorties
  prix_unitaire: number; // prix de l'unité de vente (bouteille ou cageot)
  total: number;
  cout: number; // coût d'achat total (marge)
}

export interface LigneEmballage {
  emballage_id: string;
  nom: string;
  consigne_unitaire: number;
  prix_vente: number;
  sortis: number; // emballages consignés remis au client
  achetes: number; // emballages achetés définitivement
  rendus: number; // vides rapportés
  montant: number; // montant net pour cette ligne (+ à payer / − à rembourser)
}

export interface Vente {
  id: string;
  numero: string;
  date: string;
  client_id: string | null;
  client_nom: string;
  user_id: string;
  user_nom: string;
  lignes: VenteLigne[];
  emballages: LigneEmballage[];
  total_liquide: number;
  remise: number;
  consigne: number; // consigne des emballages sortis (+)
  emballages_achetes: number; // emballages achetés définitivement (+)
  deconsigne: number; // valeur des vides rendus (−)
  net: number;
  paye: number;
  mode_paiement: ModePaiement;
  reste: number; // ajouté à la dette du client
  situation: Record<string, number>; // compte emballage après opération
  solde_apres: number;
  updated_at: string;
}

export interface Retour {
  id: string;
  numero: string;
  date: string;
  client_id: string | null; // null : client passager
  client_nom: string;
  user_id: string;
  user_nom: string;
  lignes: LigneEmballage[]; // sortis = 0 ; rendus / achetes renseignés
  total_rembourse: number; // vides rendus × consigne
  total_achat: number; // manquants : (prix − consigne déjà versée)
  net: number; // > 0 : à rembourser au client ; < 0 : le client paie
  mode: "especes" | "compte";
  situation: Record<string, number>;
  solde_apres: number;
  updated_at: string;
}

export interface Paiement {
  id: string;
  numero: string;
  date: string;
  client_id: string;
  client_nom: string;
  montant: number;
  mode: ModePaiement;
  note: string;
  user_id: string;
  user_nom: string;
  solde_apres: number;
  updated_at: string;
}

export interface ReceptionLigne {
  produit_id: string;
  designation: string;
  unites: number;
  cageots: number;
  prix_achat: number; // par unité
  total: number;
}

export interface Reception {
  id: string;
  numero: string;
  date: string;
  fournisseur_id: string;
  fournisseur_nom: string;
  lignes: ReceptionLigne[];
  emballages: LigneEmballage[]; // sortis = reçus du fournisseur, rendus = vides renvoyés
  total_achat: number;
  consigne_nette: number;
  total: number;
  user_id: string;
  user_nom: string;
  updated_at: string;
}

export type TypeMouvement =
  | "vente"
  | "retour_client"
  | "reception"
  | "retour_fournisseur"
  | "ajustement"
  | "casse"
  | "inventaire";

export interface MouvementStock {
  id: string;
  date: string;
  type: TypeMouvement;
  cible: "produit" | "emballage";
  cible_id: string;
  cible_nom: string;
  delta: number;
  stock_apres: number;
  document: string; // numéro du document lié
  note: string;
  user_id: string;
  user_nom: string;
  updated_at: string;
}

export interface Entreprise {
  id: "entreprise";
  nom: string;
  adresse: string;
  telephone: string;
  email: string;
  nif: string;
  stat: string;
  rcs: string;
  logo: string | null; // data URL
  pied_facture: string;
  updated_at: string;
}

export interface Compteur {
  cle: string; // ex. « FAC-2026 »
  valeur: number;
}

// ---- Opérations (journal de synchronisation) ----

export type Effet =
  | { kind: "stock_produit"; id: string; delta: number }
  | { kind: "stock_vide"; id: string; delta: number }
  | { kind: "compte_client"; client_id: string; emballage_id: string; delta: number }
  | { kind: "compte_fournisseur"; fournisseur_id: string; emballage_id: string; delta: number }
  | { kind: "solde_client"; client_id: string; delta: number };

export type TableDocument =
  | "ventes"
  | "retours"
  | "paiements"
  | "receptions"
  | "mouvements";

export type TableReference =
  | "produits"
  | "emballages"
  | "clients"
  | "fournisseurs"
  | "utilisateurs"
  | "entreprise";

export interface Operation {
  id: string;
  date: string;
  type: "vente" | "retour" | "paiement" | "reception" | "mouvement" | "reference";
  documents: Partial<Record<TableDocument, Record<string, unknown>[]>>;
  references: Partial<Record<TableReference, Record<string, unknown>[]>>;
  effets: Effet[];
  autoriser_negatif: boolean;
  user_id: string;
}

export interface OutboxEntry {
  seq?: number;
  op: Operation;
  tentatives: number;
  erreur: string | null;
}
