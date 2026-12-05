// Petits utilitaires d'affichage, d'export et de navigation.

import { db } from "./db";

/** « 40 bouteilles », « 1 cageot » */
export const pl = (n: number, mot: string, pluriel = `${mot}s`) => `${n} ${Math.abs(n) > 1 ? pluriel : mot}`;

export const dateCourte = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
export const dateHeure = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

// ---------- Passage d'un client d'un écran à l'autre ----------
let clientCible: string | null = null;
export const cible = {
  poser: (id: string) => {
    clientCible = id;
  },
  /** Lecture puis effacement différé (compatible avec le double rendu de StrictMode). */
  prendre: () => {
    const id = clientCible;
    setTimeout(() => {
      clientCible = null;
    }, 0);
    return id;
  },
};

// ---------- Export CSV (compatible Excel : séparateur « ; », BOM UTF-8) ----------
export function exporterCsv(nom: string, lignes: Record<string, unknown>[]) {
  if (!lignes.length) return;
  const cols = Object.keys(lignes[0]);
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [cols.join(";"), ...lignes.map((l) => cols.map((c) => esc(l[c])).join(";"))].join("\r\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

// ---------- Sauvegarde / restauration ----------
const TABLES_SAUVEGARDE = [
  "produits", "emballages", "clients", "comptes", "fournisseurs", "comptesFournisseur", "ventes",
  "retours", "paiements", "receptions", "mouvements", "utilisateurs", "entreprise", "compteurs",
];

export async function sauvegarder() {
  const tables: Record<string, unknown[]> = {};
  for (const t of TABLES_SAUVEGARDE) tables[t] = await db.table(t).toArray();
  const blob = new Blob([JSON.stringify({ application: "boissons-gros", version: 1, date: new Date().toISOString(), tables })], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `sauvegarde-boissons-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
}

export async function restaurer(fichier: File) {
  const data = JSON.parse(await fichier.text());
  if (data?.application !== "boissons-gros" || !data.tables) throw new Error("Fichier de sauvegarde invalide.");
  await db.transaction("rw", db.tables, async () => {
    for (const t of TABLES_SAUVEGARDE) {
      await db.table(t).clear();
      if (Array.isArray(data.tables[t])) await db.table(t).bulkAdd(data.tables[t]);
    }
    await db.outbox.clear();
  });
}

/** Réduit une image (logo, photo produit) en data URL légère. */
export function imageEnDataUrl(fichier: File, taille = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, taille / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL("image/jpeg", 0.85));
      URL.revokeObjectURL(img.src);
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(fichier);
  });
}
