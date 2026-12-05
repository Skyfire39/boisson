"use client";

import { Store, User, UserPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { useClients } from "@/lib/hooks";
import { ar } from "@/lib/money";
import type { Client } from "@/lib/types";
import { Row, SearchBar, Section, Sheet } from "./ui";

export const TYPES_CLIENT: Record<Client["type"], string> = {
  epicerie: "Épicerie",
  bar: "Bar",
  hotel: "Hôtel / restaurant",
  particulier: "Particulier",
  autre: "Autre",
};

export function soldeTexte(solde: number) {
  if (solde > 0) return { txt: `Doit ${ar(solde)}`, color: "var(--red)" };
  if (solde < 0) return { txt: `Avoir ${ar(-solde)}`, color: "var(--green)" };
  return { txt: "À jour", color: "var(--label-2)" };
}

export function ClientPicker({
  open, onClose, onPick, passager = true, onNouveau,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (c: Client | null) => void;
  passager?: boolean;
  onNouveau?: () => void;
}) {
  const clients = useClients();
  const [q, setQ] = useState("");
  const liste = useMemo(() => {
    const s = q.trim().toLowerCase();
    return clients.filter((c) => c.actif && (!s || `${c.nom} ${c.telephone} ${c.adresse}`.toLowerCase().includes(s)));
  }, [clients, q]);

  return (
    <Sheet open={open} onClose={onClose} title="Choisir le client" large>
      <SearchBar value={q} onChange={setQ} placeholder="Nom, téléphone, quartier" />
      {(passager || onNouveau) && (
        <Section>
          {passager && (
            <Row icon={<User size={17} />} iconBg="#8e8e93" title="Client passager" subtitle="Paiement comptant, sans compte emballage" onClick={() => { onPick(null); onClose(); }} />
          )}
          {onNouveau && <Row icon={<UserPlus size={17} />} iconBg="var(--green)" title="Nouveau client" onClick={onNouveau} />}
        </Section>
      )}
      <Section title={`${liste.length} client${liste.length > 1 ? "s" : ""}`}>
        {liste.map((c) => {
          const s = soldeTexte(c.solde);
          return (
            <Row
              key={c.id}
              icon={<Store size={17} />}
              iconBg="var(--indigo)"
              title={c.nom}
              subtitle={`${TYPES_CLIENT[c.type]} · ${c.adresse || c.telephone}`}
              value={<span className="text-[13px]" style={{ color: s.color }}>{s.txt}</span>}
              onClick={() => { onPick(c); onClose(); setQ(""); }}
            />
          );
        })}
      </Section>
    </Sheet>
  );
}
