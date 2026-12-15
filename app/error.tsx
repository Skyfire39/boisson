"use client";

import { useEffect } from "react";
import { PageErreur } from "@/components/PageErreur";

export default function Erreur({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  // Un morceau de l'application n'a pas pu être téléchargé (réseau coupé
  // pendant la navigation) : un rechargement complet passe par le cache hors ligne.
  const chargement = error instanceof Error && /chunk|loading|fetch|import/i.test(`${error.name} ${error.message}`);
  return <PageErreur genre="erreur" onRetry={chargement ? () => window.location.reload() : retry} />;
}
