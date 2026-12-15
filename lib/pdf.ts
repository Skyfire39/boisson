// Factures et reçus PDF : A4 et ticket 80 mm (imprimante thermique).
// jsPDF est chargé à la demande pour garder l'application légère.

import type { jsPDF as JsPDF } from "jspdf";
import { texteSituation } from "./calc";
import { arPdf as A, montantEnLettres, nombre } from "./money";
import type { Client, Emballage, Entreprise, ModePaiement, Paiement, Retour, Vente } from "./types";

export type FormatPdf = "a4" | "ticket";

export const LIBELLE_MODE: Record<ModePaiement, string> = {
  especes: "Espèces",
  mvola: "MVola",
  orange: "Orange Money",
  airtel: "Airtel Money",
  credit: "À crédit",
};

interface Contexte {
  entreprise: Entreprise | undefined;
  client: Client | null | undefined;
  emballages: Map<string, Emballage>;
}

const n = (x: number) => nombre(x, " ");
const dateFr = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

async function charger() {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  return { jsPDF, autoTable };
}

const finY = (doc: JsPDF) => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

// ---------------------------------------------------------------------
// En-tête A4 commun
// ---------------------------------------------------------------------
function enteteA4(doc: JsPDF, ctx: Contexte, titre: string, numero: string, date: string) {
  const e = ctx.entreprise;
  let x = 15;
  if (e?.logo) {
    try {
      const fmt = e.logo.startsWith("data:image/png") ? "PNG" : "JPEG";
      doc.addImage(e.logo, fmt, 15, 12, 24, 24, undefined, "FAST");
      x = 44;
    } catch {
      /* logo illisible : ignoré */
    }
  }
  doc.setFont("helvetica", "bold").setFontSize(15).setTextColor(0);
  doc.text(e?.nom || "Mon entreprise", x, 18);
  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(70);
  const infos = [
    e?.adresse,
    [e?.telephone && `Tél. ${e.telephone}`, e?.email].filter(Boolean).join(" · "),
    [e?.nif && `NIF ${e.nif}`, e?.stat && `STAT ${e.stat}`, e?.rcs && `RCS ${e.rcs}`].filter(Boolean).join(" · "),
  ].filter(Boolean) as string[];
  infos.forEach((l, i) => doc.text(l, x, 23.5 + i * 4.2));

  doc.setFont("helvetica", "bold").setFontSize(20).setTextColor(0, 122, 255);
  doc.text(titre, 195, 19, { align: "right" });
  doc.setFontSize(10).setTextColor(0);
  doc.text(`N° ${numero}`, 195, 25.5, { align: "right" });
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(70);
  doc.text(dateFr(date), 195, 30.5, { align: "right" });

  // Bloc client
  const c = ctx.client;
  doc.setDrawColor(220).setFillColor(247, 247, 250);
  doc.roundedRect(15, 40, 180, 20, 2.5, 2.5, "F");
  doc.setFontSize(8).setTextColor(120).text("CLIENT", 19, 45.5);
  doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(0);
  doc.text(c?.nom ?? "Client passager", 19, 51);
  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(70);
  const lc = [c?.telephone && `Tél. ${c.telephone}`, c?.adresse].filter(Boolean).join(" · ");
  if (lc) doc.text(lc, 19, 56);
  const fisc = [c?.nif && `NIF ${c.nif}`, c?.stat && `STAT ${c.stat}`].filter(Boolean).join(" · ");
  if (fisc) doc.text(fisc, 191, 51, { align: "right" });
  return 66;
}

const STYLE_TABLE = {
  theme: "plain" as const,
  styles: { font: "helvetica", fontSize: 9, cellPadding: { top: 2, bottom: 2, left: 2, right: 2 }, textColor: 20 },
  headStyles: { fillColor: [0, 122, 255] as [number, number, number], textColor: 255, fontStyle: "bold" as const, fontSize: 8.5 },
  alternateRowStyles: { fillColor: [247, 247, 250] as [number, number, number] },
  margin: { left: 15, right: 15 },
};

function totaux(doc: JsPDF, y: number, lignes: [string, string, boolean?][]) {
  const x1 = 118, x2 = 195;
  for (const [lib, val, fort] of lignes) {
    if (fort) {
      doc.setFillColor(0, 122, 255).roundedRect(x1 - 3, y - 4.6, x2 - x1 + 3, 7.2, 1.5, 1.5, "F");
      doc.setFont("helvetica", "bold").setFontSize(10.5).setTextColor(255);
    } else {
      doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(30);
    }
    doc.text(lib, x1, y);
    doc.text(val, x2 - 2, y, { align: "right" });
    y += fort ? 8.5 : 5.8;
  }
  doc.setTextColor(0);
  return y;
}

function piedA4(doc: JsPDF, ctx: Contexte, y: number, situation: Record<string, number>, vendeur: string) {
  if (ctx.client) {
    doc.setFillColor(255, 247, 230).roundedRect(15, y, 180, 11, 2, 2, "F");
    doc.setFont("helvetica", "bold").setFontSize(9).setTextColor(160, 90, 0);
    doc.text(doc.splitTextToSize(texteSituation(situation, ctx.emballages), 172), 19, y + 6.8);
    y += 16;
  }
  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(90);
  doc.text(`Servi par : ${vendeur}`, 15, y);
  if (ctx.entreprise?.pied_facture) doc.text(doc.splitTextToSize(ctx.entreprise.pied_facture, 180), 15, y + 5);
  const h = doc.internal.pageSize.getHeight();
  doc.setFontSize(7.5).setTextColor(150).text("Montants en Ariary (MGA)", 105, h - 8, { align: "center" });
}

function lignesEmballagesTable(lignes: Vente["emballages"]) {
  return lignes.map((l) => [
    l.nom,
    l.sortis - l.achetes ? n(l.sortis - l.achetes) : "",
    l.achetes ? n(l.achetes) : "",
    l.rendus ? n(l.rendus) : "",
    n(l.consigne_unitaire),
    A(l.montant),
  ]);
}

// ---------------------------------------------------------------------
// Facture de vente
// ---------------------------------------------------------------------
export async function pdfVente(v: Vente, ctx: Contexte, format: FormatPdf): Promise<Blob> {
  const { jsPDF, autoTable } = await charger();
  if (format === "ticket") return ticket(jsPDF, (doc, y) => ticketVente(doc, y, v, ctx));

  const doc = new jsPDF({ unit: "mm", format: "a4" });
  let y = enteteA4(doc, ctx, "FACTURE", v.numero, v.date);
  autoTable(doc, {
    ...STYLE_TABLE,
    startY: y,
    head: [["Boissons", "Qté", "Unité", "Prix unitaire", "Total"]],
    body: v.lignes.map((l) => [l.designation, n(l.quantite), l.mode === "cageot" ? `Cageot/pack (${l.unites} u.)` : "Unité", A(l.prix_unitaire), A(l.total)]),
    columnStyles: { 1: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right", fontStyle: "bold" } },
  });
  y = finY(doc) + 5;
  if (v.emballages.length) {
    autoTable(doc, {
      ...STYLE_TABLE,
      startY: y,
      head: [["Emballages", "Consignés", "Achetés", "Rendus", "Consigne u.", "Montant"]],
      body: lignesEmballagesTable(v.emballages),
      headStyles: { ...STYLE_TABLE.headStyles, fillColor: [255, 149, 0] },
      columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right", fontStyle: "bold" } },
    });
    y = finY(doc) + 5;
  }
  const consigneNette = v.consigne + v.emballages_achetes - v.deconsigne;
  const t: [string, string, boolean?][] = [["Total liquide", A(v.total_liquide)]];
  if (v.remise) t.push(["Remise", A(-v.remise)]);
  t.push(["Consigne emballages (+)", A(v.consigne)]);
  if (v.emballages_achetes) t.push(["Emballages achetés (+)", A(v.emballages_achetes)]);
  if (v.deconsigne) t.push(["Vides rendus (-)", A(-v.deconsigne)]);
  t.push(["Consigne nette", A(consigneNette)]);
  t.push([v.net >= 0 ? "NET À PAYER" : "À REMBOURSER", A(Math.abs(v.net)), true]);
  t.push([`Payé (${LIBELLE_MODE[v.mode_paiement]})`, A(v.paye)]);
  if (v.reste) t.push([libelleReste(v), A(Math.abs(v.reste))]);
  if (v.client_id) t.push([v.solde_apres >= 0 ? "Solde dû total" : "Avoir total", A(Math.abs(v.solde_apres))]);
  const yFin = totaux(doc, y + 4, t);

  doc.setFont("helvetica", "italic").setFontSize(9).setTextColor(60);
  doc.text(doc.splitTextToSize(`Arrêtée la présente facture à la somme de : ${montantEnLettres(Math.abs(v.net))}.`, 95), 15, y + 4);
  piedA4(doc, ctx, Math.max(yFin, y + 20) + 4, v.situation, v.user_nom);
  return doc.output("blob");
}

// ---------------------------------------------------------------------
// Reçu de retour d'emballages
// ---------------------------------------------------------------------
export async function pdfRetour(r: Retour, ctx: Contexte, format: FormatPdf): Promise<Blob> {
  const { jsPDF, autoTable } = await charger();
  if (format === "ticket") return ticket(jsPDF, (doc, y) => ticketRetour(doc, y, r, ctx));
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  let y = enteteA4(doc, ctx, "REÇU DE RETOUR", r.numero, r.date);
  autoTable(doc, {
    ...STYLE_TABLE,
    startY: y,
    head: [["Emballage", "Rendus", "Consigne u.", "Remboursé", "Cassés / achetés", "Prix - consigne", "À payer"]],
    body: r.lignes.map((l) => [
      l.nom, n(l.rendus), n(l.consigne_unitaire), A(l.rendus * l.consigne_unitaire),
      n(l.achetes), n(l.prix_vente - l.consigne_unitaire), A(l.achetes * (l.prix_vente - l.consigne_unitaire)),
    ]),
    headStyles: { ...STYLE_TABLE.headStyles, fillColor: [255, 149, 0] },
    columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" } },
  });
  y = finY(doc) + 5;
  const t: [string, string, boolean?][] = [
    ["Consigne remboursée", A(r.total_rembourse)],
    ["Emballages achetés (-)", A(-r.total_achat)],
    [r.net >= 0 ? "NET À REMBOURSER" : "NET À PAYER", A(Math.abs(r.net)), true],
    ["Règlement", r.mode === "especes" ? "Espèces" : "Sur le compte client"],
    ...(r.client_id ? [[r.solde_apres >= 0 ? "Solde dû total" : "Avoir total", A(Math.abs(r.solde_apres))] as [string, string]] : []),
  ];
  const yFin = totaux(doc, y + 4, t);
  doc.setFont("helvetica", "italic").setFontSize(9).setTextColor(60);
  doc.text(doc.splitTextToSize(`Arrêté le présent reçu à la somme de : ${montantEnLettres(Math.abs(r.net))}.`, 95), 15, y + 4);
  doc.text(doc.splitTextToSize("Les emballages achetés sortent définitivement du compte et ne sont plus remboursables.", 95), 15, y + 16);
  piedA4(doc, ctx, Math.max(yFin, y + 26) + 4, r.situation, r.user_nom);
  return doc.output("blob");
}

export async function pdfPaiement(p: Paiement, ctx: Contexte): Promise<Blob> {
  const { jsPDF } = await charger();
  return ticket(jsPDF, (doc, y) => {
    y = ticketEntete(doc, y, ctx, "REÇU DE PAIEMENT", p.numero, p.date);
    y = tLigne(doc, y, "Montant reçu", A(p.montant), true);
    y = tLigne(doc, y, "Mode", LIBELLE_MODE[p.mode]);
    if (p.note) y = tTexte(doc, y, p.note);
    y = tLigne(doc, y, p.solde_apres >= 0 ? "Reste dû" : "Avoir", A(Math.abs(p.solde_apres)));
    return tPied(doc, y + 2, ctx, p.user_nom);
  });
}

// ---------------------------------------------------------------------
// Ticket 80 mm (zone imprimable ≈ 72 mm). Rendu en deux passes :
// on mesure la hauteur, puis on crée une page à la bonne taille.
// ---------------------------------------------------------------------
const TW = 80, M = 4;
type Rendu = (doc: JsPDF, y: number) => number;

async function ticket(jsPDF: typeof JsPDF, rendu: Rendu): Promise<Blob> {
  const essai = new jsPDF({ unit: "mm", format: [TW, 1000] });
  const h = rendu(essai, 6) + 8;
  const doc = new jsPDF({ unit: "mm", format: [TW, Math.max(h, 60)] });
  rendu(doc, 6);
  return doc.output("blob");
}

function tCentre(doc: JsPDF, y: number, txt: string, taille = 8, gras = false) {
  doc.setFont("helvetica", gras ? "bold" : "normal").setFontSize(taille);
  const l = doc.splitTextToSize(txt, TW - 2 * M) as string[];
  doc.text(l, TW / 2, y, { align: "center" });
  return y + l.length * taille * 0.42;
}
function tLigne(doc: JsPDF, y: number, g: string, d: string, gras = false) {
  doc.setFont("helvetica", gras ? "bold" : "normal").setFontSize(gras ? 9.5 : 8);
  doc.text(g, M, y);
  doc.text(d, TW - M, y, { align: "right" });
  return y + (gras ? 5 : 4);
}
function tTexte(doc: JsPDF, y: number, txt: string, taille = 7.5) {
  doc.setFont("helvetica", "normal").setFontSize(taille);
  const l = doc.splitTextToSize(txt, TW - 2 * M) as string[];
  doc.text(l, M, y);
  return y + l.length * taille * 0.42 + 1;
}
function tSep(doc: JsPDF, y: number) {
  doc.setLineDashPattern([0.8, 0.8], 0).setDrawColor(0).line(M, y, TW - M, y);
  return y + 4;
}
function ticketEntete(doc: JsPDF, y: number, ctx: Contexte, titre: string, numero: string, date: string) {
  const e = ctx.entreprise;
  doc.setTextColor(0);
  y = tCentre(doc, y, e?.nom || "Mon entreprise", 11, true) + 1;
  if (e?.adresse) y = tCentre(doc, y, e.adresse, 7.5);
  if (e?.telephone) y = tCentre(doc, y, `Tél. ${e.telephone}`, 7.5);
  const fisc = [e?.nif && `NIF ${e.nif}`, e?.stat && `STAT ${e.stat}`].filter(Boolean).join(" ");
  if (fisc) y = tCentre(doc, y, fisc, 7);
  if (e?.rcs) y = tCentre(doc, y, `RCS ${e.rcs}`, 7);
  y = tSep(doc, y + 1);
  y = tCentre(doc, y, `${titre} ${numero}`, 9, true);
  y = tCentre(doc, y, dateFr(date), 7.5);
  y = tCentre(doc, y, `Client : ${ctx.client?.nom ?? "Client passager"}`, 8) + 1;
  return tSep(doc, y);
}
function tPied(doc: JsPDF, y: number, ctx: Contexte, vendeur: string) {
  y = tSep(doc, y);
  y = tCentre(doc, y, `Servi par ${vendeur}`, 7);
  if (ctx.entreprise?.pied_facture) y = tCentre(doc, y, ctx.entreprise.pied_facture, 7);
  return y;
}

function ticketVente(doc: JsPDF, y: number, v: Vente, ctx: Contexte) {
  y = ticketEntete(doc, y, ctx, "FACTURE", v.numero, v.date);
  for (const l of v.lignes) {
    y = tTexte(doc, y, l.designation, 8);
    y = tLigne(doc, y - 0.5, `  ${l.quantite} ${l.mode === "cageot" ? "cag." : "u."} × ${n(l.prix_unitaire)}`, A(l.total));
  }
  if (v.emballages.length) {
    y = tSep(doc, y);
    doc.setFont("helvetica", "bold").setFontSize(8).text("Emballages", M, y);
    y += 4;
    for (const l of v.emballages) {
      y = tTexte(doc, y, l.nom, 7.5);
      const parts = [
        l.sortis - l.achetes ? `+${l.sortis - l.achetes}` : "",
        l.achetes ? `achat ${l.achetes}` : "",
        l.rendus ? `rendus -${l.rendus}` : "",
      ].filter(Boolean).join("  ");
      y = tLigne(doc, y - 0.5, `  ${parts}`, A(l.montant));
    }
  }
  y = tSep(doc, y);
  y = tLigne(doc, y, "Total liquide", A(v.total_liquide));
  if (v.remise) y = tLigne(doc, y, "Remise", A(-v.remise));
  y = tLigne(doc, y, "Consigne (+)", A(v.consigne + v.emballages_achetes));
  if (v.deconsigne) y = tLigne(doc, y, "Vides rendus (-)", A(-v.deconsigne));
  y = tLigne(doc, y + 1, v.net >= 0 ? "NET À PAYER" : "À REMBOURSER", A(Math.abs(v.net)), true);
  y = tLigne(doc, y, `Payé ${LIBELLE_MODE[v.mode_paiement]}`, A(v.paye));
  if (v.reste) y = tLigne(doc, y, libelleReste(v), A(Math.abs(v.reste)));
  if (v.client_id) y = tLigne(doc, y, v.solde_apres >= 0 ? "Solde dû total" : "Avoir total", A(Math.abs(v.solde_apres)));
  y = tTexte(doc, y + 1, montantEnLettres(Math.abs(v.net)), 7);
  if (v.client_id) y = tTexte(doc, y + 1, texteSituation(v.situation, ctx.emballages), 7.5);
  return tPied(doc, y, ctx, v.user_nom);
}

function ticketRetour(doc: JsPDF, y: number, r: Retour, ctx: Contexte) {
  y = ticketEntete(doc, y, ctx, "RETOUR", r.numero, r.date);
  for (const l of r.lignes) {
    y = tTexte(doc, y, l.nom, 8);
    if (l.rendus) y = tLigne(doc, y - 0.5, `  Rendus ${l.rendus} × ${n(l.consigne_unitaire)}`, A(l.rendus * l.consigne_unitaire));
    if (l.achetes) y = tLigne(doc, y, `  Achetés ${l.achetes} × ${n(l.prix_vente - l.consigne_unitaire)}`, A(-l.achetes * (l.prix_vente - l.consigne_unitaire)));
  }
  y = tSep(doc, y);
  y = tLigne(doc, y, r.net >= 0 ? "À REMBOURSER" : "À PAYER", A(Math.abs(r.net)), true);
  y = tLigne(doc, y, "Règlement", r.mode === "especes" ? "Espèces" : "Compte client");
  y = tTexte(doc, y + 1, montantEnLettres(Math.abs(r.net)), 7);
  if (r.client_id) y = tTexte(doc, y + 1, texteSituation(r.situation, ctx.emballages), 7.5);
  return tPied(doc, y, ctx, r.user_nom);
}

// ---------------------------------------------------------------------
// Télécharger / imprimer / partager
// ---------------------------------------------------------------------
export function telecharger(blob: Blob, nom: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function imprimer(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const iframe = document.createElement("iframe");
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  iframe.src = url;
  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      window.open(url, "_blank");
    }
  };
  document.body.appendChild(iframe);
  setTimeout(() => {
    iframe.remove();
    URL.revokeObjectURL(url);
  }, 60_000);
}

/** Numéro malgache « 034 12 345 67 » -> « 261341234567 » pour WhatsApp. */
/** Reste > 0 : crédit accordé ; < 0 : déduit d'une dette antérieure ou mis en avoir. */
export function libelleReste(v: Vente) {
  if (v.reste > 0) return "Reste dû";
  return v.solde_apres - v.reste > 0 ? "Déduit de la dette" : "Porté en avoir";
}

export function numeroWhatsApp(tel: string | undefined) {
  const d = (tel ?? "").replace(/\D/g, "").replace(/^00/, "");
  if (!d) return "";
  if (d.startsWith("261")) return d;
  return `261${d.replace(/^0/, "")}`;
}

export async function partager(blob: Blob, nom: string, texte: string, telephone?: string) {
  const fichier = new File([blob], nom, { type: "application/pdf" });
  if (navigator.canShare?.({ files: [fichier] })) {
    try {
      await navigator.share({ files: [fichier], title: nom, text: texte });
      return;
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
    }
  }
  // Repli : WhatsApp avec le résumé, et le PDF téléchargé pour le joindre.
  telecharger(blob, nom);
  const num = numeroWhatsApp(telephone);
  window.open(`https://wa.me/${num}?text=${encodeURIComponent(texte)}`, "_blank");
}

export function resumeVente(v: Vente, entreprise?: Entreprise) {
  return [
    `${entreprise?.nom ?? ""} — Facture ${v.numero}`.trim(),
    `Net à payer : ${A(v.net)}`,
    `Payé : ${A(v.paye)}${v.reste > 0 ? ` · Reste dû : ${A(v.reste)}` : ""}`,
  ].join("\n");
}
