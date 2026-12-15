// Formatage de l'Ariary et montant en lettres (français).

/** « 12 500 Ar » — espace insécable entre les milliers, pas de décimales. */
export function ar(montant: number, sep = " "): string {
  const n = Math.round(montant);
  const signe = n < 0 ? "−" : "";
  const abs = Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  return `${signe}${abs}${sep}Ar`;
}

/** Version pour PDF : espaces simples (polices standard). */
export const arPdf = (montant: number) => ar(montant, " ").replace("−", "-");

export function nombre(n: number, sep = " "): string {
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

const UNITES = [
  "zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf",
  "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize",
  "dix-sept", "dix-huit", "dix-neuf",
];
const DIZAINES = ["", "", "vingt", "trente", "quarante", "cinquante", "soixante"];

/** 0 – 99, orthographe traditionnelle (traits d'union sous cent). */
function moinsDeCent(n: number, finale: boolean): string {
  if (n < 20) return UNITES[n];
  const d = Math.floor(n / 10);
  const u = n % 10;
  if (d === 7 || d === 9) {
    const base = d === 7 ? "soixante" : "quatre-vingt";
    const reste = 10 + u;
    if (d === 7 && u === 1) return "soixante et onze";
    return `${base}-${UNITES[reste]}`;
  }
  if (d === 8) {
    if (u === 0) return finale ? "quatre-vingts" : "quatre-vingt";
    return `quatre-vingt-${UNITES[u]}`;
  }
  if (u === 0) return DIZAINES[d];
  if (u === 1) return `${DIZAINES[d]} et un`;
  return `${DIZAINES[d]}-${UNITES[u]}`;
}

/** 0 – 999. `finale` : le nombre termine l'expression (accord de cents / vingts). */
function moinsDeMille(n: number, finale: boolean): string {
  const c = Math.floor(n / 100);
  const r = n % 100;
  const parts: string[] = [];
  if (c > 0) {
    if (c === 1) parts.push("cent");
    else parts.push(`${UNITES[c]} ${r === 0 && finale ? "cents" : "cent"}`);
  }
  if (r > 0 || c === 0) parts.push(moinsDeCent(r, finale));
  return parts.join(" ");
}

/** Convertit un entier positif en toutes lettres. */
export function enLettres(n: number): string {
  n = Math.floor(Math.abs(n));
  if (n === 0) return "zéro";
  const milliards = Math.floor(n / 1_000_000_000);
  const millions = Math.floor((n % 1_000_000_000) / 1_000_000);
  const milliers = Math.floor((n % 1_000_000) / 1000);
  const reste = n % 1000;
  const parts: string[] = [];
  // « million » et « milliard » sont des noms : cents/vingts gardent leur s devant eux.
  if (milliards) parts.push(`${moinsDeMille(milliards, true)} milliard${milliards > 1 ? "s" : ""}`);
  if (millions) parts.push(`${moinsDeMille(millions, true)} million${millions > 1 ? "s" : ""}`);
  // « mille » est invariable et n'est jamais précédé de « un » ; cents/vingts s'y figent.
  if (milliers) parts.push(milliers === 1 ? "mille" : `${moinsDeMille(milliers, false)} mille`);
  if (reste) parts.push(moinsDeMille(reste, true));
  return parts.join(" ");
}

/** « Cent vingt-cinq mille Ariary » */
export function montantEnLettres(montant: number): string {
  const txt = enLettres(montant);
  // « deux millions d'Ariary » : million et milliard sont des noms.
  const unite = /(million|milliard)s?$/.test(txt) ? "d'Ariary" : "Ariary";
  const phrase = `${montant < 0 ? "moins " : ""}${txt} ${unite}`;
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}
