"use client";

// Apparence : Automatique (suit le téléphone), Clair ou Sombre, mémorisée sur l'appareil.
// Le script qui l'applique avant l'affichage est dans lib/theme-script.ts.

import { useSyncExternalStore } from "react";
import { CLE_THEME as CLE } from "./theme-script";

export type Theme = "auto" | "clair" | "sombre";

const EVENEMENT = "boissons:theme";

declare global {
  interface Window {
    __appliquerTheme?: () => void;
  }
}

function lire(): Theme {
  try {
    const v = localStorage.getItem(CLE);
    return v === "clair" || v === "sombre" ? v : "auto";
  } catch {
    return "auto";
  }
}

function abonner(cb: () => void) {
  window.addEventListener(EVENEMENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENEMENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function changerTheme(t: Theme) {
  try {
    if (t === "auto") localStorage.removeItem(CLE);
    else localStorage.setItem(CLE, t);
  } catch {
    /* stockage indisponible : le choix vaut pour cette page seulement */
  }
  window.__appliquerTheme?.();
  window.dispatchEvent(new Event(EVENEMENT));
}

export function useTheme(): [Theme, (t: Theme) => void] {
  const t = useSyncExternalStore(abonner, lire, () => "auto" as Theme);
  return [t, changerTheme];
}

export const LIBELLE_THEME: Record<Theme, string> = { auto: "Automatique", clair: "Clair", sombre: "Sombre" };
