"use client";

import { ClipboardList } from "lucide-react";
import type { ComponentType } from "react";
import type { Role } from "@/lib/types";
import { useSession } from "@/lib/session";
import { Login } from "./Login";
import { Empty } from "./ui";

/**
 * Garde de connexion placée dans chaque page (et non dans la mise en page),
 * pour que la mise en page rende toujours ses enfants.
 */
export function ecran(Composant: ComponentType, role?: Role) {
  return function Ecran() {
    const { pret, acteur } = useSession();
    if (!pret) {
      return (
        <div className="flex min-h-[80dvh] flex-col items-center justify-center gap-3 text-label-2">
          <div className="flex h-16 w-16 items-center justify-center rounded-[18px] bg-blue text-white shadow-lg">
            <ClipboardList size={32} />
          </div>
          <p className="text-[15px]">Préparation des données…</p>
        </div>
      );
    }
    if (!acteur) return <Login />;
    if (role && acteur.role !== role)
      return <Empty icon={<ClipboardList size={44} />} title="Accès réservé" text="Cette page est réservée à l'administrateur." />;
    return <Composant />;
  };
}
