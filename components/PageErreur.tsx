"use client";

import { CloudOff, House, RotateCw, SearchX, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore, type ReactNode } from "react";

function abonnerReseau(f: () => void) {
  window.addEventListener("online", f);
  window.addEventListener("offline", f);
  return () => {
    window.removeEventListener("online", f);
    window.removeEventListener("offline", f);
  };
}

/** true quand l'appareil n'a plus de réseau. */
export function useHorsLigne() {
  return useSyncExternalStore(abonnerReseau, () => !navigator.onLine, () => false);
}

type Genre = "introuvable" | "hors-ligne" | "erreur";

const CONTENU: Record<Genre, { icone: ReactNode; code?: string; titre: string; texte: string }> = {
  introuvable: {
    icone: <SearchX size={40} />,
    code: "404",
    titre: "Page introuvable",
    texte: "Ce lien est incorrect ou la page n'existe plus. Vos données ne sont pas touchées.",
  },
  "hors-ligne": {
    icone: <CloudOff size={40} />,
    titre: "Pas de connexion Internet",
    texte:
      "Cette page n'est pas encore enregistrée sur l'appareil. Les ventes et retours déjà ouverts restent utilisables hors ligne et seront envoyés au retour du réseau.",
  },
  erreur: {
    icone: <TriangleAlert size={40} />,
    titre: "Un problème est survenu",
    texte: "La page n'a pas pu s'afficher. Réessayez ; si le problème continue, revenez à l'accueil.",
  },
};

/**
 * Page d'erreur commune : lien cassé (404), réseau coupé, erreur d'affichage.
 * Si l'appareil est hors ligne, on l'indique quel que soit le genre d'erreur.
 */
export function PageErreur({ genre, onRetry }: { genre: Genre; onRetry?: () => void }) {
  const horsLigne = useHorsLigne();
  const c = CONTENU[genre !== "introuvable" && horsLigne ? "hors-ligne" : genre];
  const reessayer = onRetry ?? (() => window.location.reload());

  return (
    <div className="flex min-h-[75dvh] flex-col items-center justify-center px-8 py-12 text-center">
      <div
        className="mb-5 flex h-20 w-20 items-center justify-center rounded-[22px]"
        style={{ background: "color-mix(in srgb, var(--blue) 14%, transparent)", color: "var(--blue)" }}
      >
        {c.icone}
      </div>
      {c.code && <p className="text-[13px] font-semibold tracking-widest text-label-2">ERREUR {c.code}</p>}
      <h1 className="mt-1 text-[22px] font-bold">{c.titre}</h1>
      <p className="mt-2 max-w-sm text-[15px] text-label-2">{c.texte}</p>
      {horsLigne && genre === "introuvable" && (
        <p className="mt-3 text-[13px] text-label-2">Vous êtes actuellement hors ligne.</p>
      )}
      <div className="mt-6 flex w-full max-w-xs flex-col gap-2.5">
        {genre !== "introuvable" && (
          <button
            type="button"
            onClick={reessayer}
            className="pressable inline-flex min-h-[50px] items-center justify-center gap-2 rounded-[14px] px-5 text-[17px] font-semibold text-white"
            style={{ background: "var(--blue)" }}
          >
            <RotateCw size={18} /> Réessayer
          </button>
        )}
        <Link
          href="/"
          className="pressable inline-flex min-h-[50px] items-center justify-center gap-2 rounded-[14px] px-5 text-[17px] font-semibold"
          style={
            genre === "introuvable"
              ? { background: "var(--blue)", color: "#fff" }
              : { background: "var(--fill)", color: "var(--blue)" }
          }
        >
          <House size={18} /> Retour à l&apos;accueil
        </Link>
      </div>
    </div>
  );
}
