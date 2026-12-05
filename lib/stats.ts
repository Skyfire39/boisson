// Statistiques du tableau de bord (fonctions pures).

import type { Vente } from "./types";

export interface Stats {
  nb: number;
  liquide: number; // liquide net de remise
  consigne: number; // consigne nette (consigne + achats − vides rendus)
  encaisse: number;
  credit: number;
  marge: number;
}

export function debutJour(d = new Date()) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
export function debutSemaine(d = new Date()) {
  const j = debutJour(d);
  j.setDate(j.getDate() - ((j.getDay() + 6) % 7)); // lundi
  return j;
}
export function debutMois(d = new Date()) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

export function stats(ventes: Vente[], depuis: Date): Stats {
  const t = depuis.getTime();
  const s: Stats = { nb: 0, liquide: 0, consigne: 0, encaisse: 0, credit: 0, marge: 0 };
  for (const v of ventes) {
    if (new Date(v.date).getTime() < t) continue;
    const liquide = v.total_liquide - v.remise;
    s.nb++;
    s.liquide += liquide;
    s.consigne += v.consigne + v.emballages_achetes - v.deconsigne;
    s.encaisse += v.paye;
    s.credit += Math.max(0, v.reste);
    s.marge += liquide - v.lignes.reduce((c, l) => c + l.cout, 0);
  }
  return s;
}

/** Liquide et consigne nette par jour sur les n derniers jours. */
export function parJour(ventes: Vente[], n = 14) {
  const jours: { date: Date; liquide: number; consigne: number }[] = [];
  const auj = debutJour();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(auj);
    d.setDate(d.getDate() - i);
    jours.push({ date: d, liquide: 0, consigne: 0 });
  }
  const t0 = jours[0].date.getTime();
  for (const v of ventes) {
    const t = new Date(v.date).getTime();
    if (t < t0) continue;
    const i = Math.floor((debutJour(new Date(v.date)).getTime() - t0) / 86_400_000);
    if (jours[i]) {
      jours[i].liquide += v.total_liquide - v.remise;
      jours[i].consigne += v.consigne + v.emballages_achetes - v.deconsigne;
    }
  }
  return jours;
}

export function topProduits(ventes: Vente[], depuis: Date, n = 5) {
  const m = new Map<string, { nom: string; unites: number; montant: number }>();
  for (const v of ventes) {
    if (new Date(v.date) < depuis) continue;
    for (const l of v.lignes) {
      const x = m.get(l.produit_id) ?? { nom: l.designation, unites: 0, montant: 0 };
      x.unites += l.unites;
      x.montant += l.total;
      m.set(l.produit_id, x);
    }
  }
  return [...m.values()].sort((a, b) => b.montant - a.montant).slice(0, n);
}

export function topClients(ventes: Vente[], depuis: Date, n = 5) {
  const m = new Map<string, { nom: string; montant: number; nb: number }>();
  for (const v of ventes) {
    if (!v.client_id || new Date(v.date) < depuis) continue;
    const x = m.get(v.client_id) ?? { nom: v.client_nom, montant: 0, nb: 0 };
    x.montant += v.total_liquide - v.remise;
    x.nb++;
    m.set(v.client_id, x);
  }
  return [...m.values()].sort((a, b) => b.montant - a.montant).slice(0, n);
}
