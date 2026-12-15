"use client";

import {
  Boxes, Ellipsis, FileText, House, LogOut, Monitor, Moon, Package, RefreshCw, Settings,
  ShoppingCart, Sun, Undo2, Users, Warehouse, WifiOff,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useEntreprise, useSync } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import { modeEnLigne } from "@/lib/supabase";
import { synchroniser } from "@/lib/sync";
import { LIBELLE_THEME, useTheme, type Theme } from "@/lib/theme";
import { ConfirmHost, Toaster, cx } from "./ui";

const ONGLETS = [
  { href: "/", label: "Accueil", icon: House },
  { href: "/vente", label: "Vente", icon: ShoppingCart },
  { href: "/clients", label: "Clients", icon: Users },
  { href: "/emballages", label: "Emballages", icon: Boxes },
  { href: "/plus", label: "Plus", icon: Ellipsis },
];

const LATERAL = [
  { href: "/", label: "Tableau de bord", icon: House, color: "var(--blue)" },
  { href: "/vente", label: "Vente", icon: ShoppingCart, color: "var(--green)" },
  { href: "/retour", label: "Retour d'emballages", icon: Undo2, color: "var(--orange)" },
  { href: "/clients", label: "Clients", icon: Users, color: "var(--indigo)" },
  { href: "/emballages", label: "Emballages", icon: Boxes, color: "var(--teal)" },
  { href: "/produits", label: "Produits", icon: Package, color: "var(--purple)" },
  { href: "/stock", label: "Stock", icon: Warehouse, color: "var(--orange)" },
  { href: "/documents", label: "Documents", icon: FileText, color: "var(--blue)" },
  { href: "/parametres", label: "Paramètres", icon: Settings, color: "#8e8e93", admin: true },
];

function actif(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

function EtatSync() {
  const s = useSync();
  if (!modeEnLigne) return null;
  const horsLigne = !s.enLigne;
  return (
    <button
      onClick={() => void synchroniser()}
      className={cx(
        "pressable flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold",
        horsLigne || s.erreur ? "bg-orange/15 text-orange" : "bg-fill text-label-2",
      )}
      title={s.erreur ?? undefined}
    >
      {horsLigne ? <WifiOff size={13} /> : <RefreshCw size={13} className={s.enCours ? "animate-spin" : ""} />}
      {horsLigne ? "Hors ligne" : s.erreur ? "Erreur sync" : "Synchronisé"}
      {s.enAttente > 0 && <span>· {s.enAttente}</span>}
    </button>
  );
}

const SUIVANT: Record<Theme, Theme> = { auto: "clair", clair: "sombre", sombre: "auto" };

/** Bouton de la barre latérale : Automatique → Clair → Sombre. */
function BoutonTheme() {
  const [theme, changer] = useTheme();
  const Icone = theme === "sombre" ? Moon : theme === "clair" ? Sun : Monitor;
  return (
    <button
      onClick={() => changer(SUIVANT[theme])}
      title={`Apparence : ${LIBELLE_THEME[theme]} (toucher pour changer)`}
      aria-label={`Apparence : ${LIBELLE_THEME[theme]}`}
      className="pressable flex h-8 w-8 items-center justify-center rounded-full bg-fill text-label-2"
    >
      <Icone size={16} />
    </button>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { acteur, pret, deconnexion } = useSession();
  const pathname = usePathname();
  const entreprise = useEntreprise();

  // Les balises theme-color sont insérées après le script du <head> : on les réaligne.
  useEffect(() => window.__appliquerTheme?.(), []);

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      const v = encodeURIComponent(process.env.NEXT_PUBLIC_VERSION_APP ?? "");
      navigator.serviceWorker.register(`/sw.js?v=${v}`, { scope: "/", updateViaCache: "none" }).catch(() => {});
    }
  }, []);

  if (!pret || !acteur) {
    return (
      <main className="safe-top min-h-dvh">
        {children}
        <Toaster />
      </main>
    );
  }

  return (
    <div className="min-h-dvh md:flex">
      {/* Barre latérale (tablette / ordinateur) */}
      <aside className="glass sticky top-0 hidden h-dvh w-[260px] shrink-0 flex-col border-r border-sep md:flex lg:w-[280px]">
        <div className="px-5 pt-6 pb-4">
          <p className="truncate text-[20px] font-bold">{entreprise?.nom || "Boissons"}</p>
          <p className="text-[13px] text-label-2">
            {acteur.nom} · {acteur.role === "admin" ? "Administrateur" : "Vendeur"}
          </p>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3">
          {LATERAL.filter((l) => !l.admin || acteur.role === "admin").map((l) => {
            const on = actif(pathname, l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                className={cx(
                  "flex min-h-[44px] items-center gap-3 rounded-[10px] px-2.5 text-[17px] transition-colors",
                  on ? "bg-blue text-white" : "hover:bg-fill",
                )}
              >
                <span
                  className="flex h-[28px] w-[28px] items-center justify-center rounded-[7px] text-white"
                  style={{ background: on ? "rgba(255,255,255,0.22)" : l.color }}
                >
                  <l.icon size={17} />
                </span>
                {l.label}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center justify-between gap-2 border-t border-sep px-4 py-3">
          <EtatSync />
          <BoutonTheme />
          <button onClick={() => void deconnexion()} className="pressable flex items-center gap-1.5 text-[15px] text-red">
            <LogOut size={16} /> Quitter
          </button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 pb-[calc(env(safe-area-inset-bottom)+64px)] md:pb-8">
        <div className="safe-top flex justify-end px-4 pt-2 md:hidden">
          <EtatSync />
        </div>
        <div className="mx-auto w-full max-w-[1200px] md:px-8 md:pt-6">{children}</div>
      </main>

      {/* Barre d'onglets (téléphone) */}
      <nav className="glass safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-sep md:hidden">
        <div className="flex">
          {ONGLETS.map((o) => {
            const on =
              o.href === "/plus"
                ? ["/plus", "/produits", "/stock", "/documents", "/parametres", "/retour"].some((p) => pathname.startsWith(p))
                : actif(pathname, o.href);
            return (
              <Link
                key={o.href}
                href={o.href}
                className={cx("flex h-[50px] flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium", on ? "text-blue" : "text-label-2")}
              >
                <o.icon size={24} strokeWidth={on ? 2.3 : 1.8} />
                {o.label}
              </Link>
            );
          })}
        </div>
      </nav>
      <Toaster />
      <ConfirmHost />
    </div>
  );
}
