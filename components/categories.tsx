import { Beer, Citrus, CupSoda, Droplet, Martini, Wine, type LucideIcon } from "lucide-react";
import type { Categorie } from "@/lib/types";

export const CATEGORIES: Record<Categorie, { label: string; pluriel: string; icon: LucideIcon; color: string }> = {
  biere: { label: "Bière", pluriel: "Bières", icon: Beer, color: "var(--orange)" },
  soda: { label: "Soda", pluriel: "Sodas", icon: CupSoda, color: "var(--red)" },
  eau: { label: "Eau", pluriel: "Eaux", icon: Droplet, color: "var(--teal)" },
  jus: { label: "Jus", pluriel: "Jus", icon: Citrus, color: "var(--green)" },
  vin: { label: "Vin", pluriel: "Vins", icon: Wine, color: "var(--purple)" },
  spiritueux: { label: "Spiritueux", pluriel: "Spiritueux", icon: Martini, color: "var(--indigo)" },
};
