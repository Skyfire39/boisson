"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db } from "@/lib/db";
import { sauverReference } from "@/lib/ops";
import { useActeur } from "@/lib/session";
import type { Client } from "@/lib/types";
import { TYPES_CLIENT } from "./ClientPicker";
import { Button, Field, MoneyField, Section, SelectField, Sheet, toast } from "./ui";

export function FormClient({ client, onClose }: { client: Client | null; onClose: () => void }) {
  const acteur = useActeur();
  const [c, setC] = useState<Client | null>(null);
  const [base, setBase] = useState<string | null>(null);
  if (client && client.id !== base) {
    setBase(client.id);
    setC(client);
  }
  if (!client && base) {
    setBase(null);
    setC(null);
  }
  const existe = useLiveQuery(() => (client ? db.clients.get(client.id) : undefined), [client?.id]);
  const set = <K extends keyof Client>(k: K, v: Client[K]) => setC((x) => (x ? { ...x, [k]: v } : x));
  return (
    <Sheet
      open={!!client && !!c}
      onClose={onClose}
      title={existe ? "Modifier le client" : "Nouveau client"}
      footer={<Button full size="lg" disabled={!c?.nom.trim()} onClick={async () => {
        if (!c) return;
        try {
          await sauverReference(acteur, "clients", { ...c, nom: c.nom.trim() });
          toast.ok(existe ? "Client modifié" : "Client créé");
          onClose();
        } catch (e) {
          toast.err(e instanceof Error ? e.message : "Erreur");
        }
      }}>Enregistrer</Button>}
    >
      {c && (
        <>
          <Section>
            <Field label="Nom" value={c.nom} onChange={(v) => set("nom", v)} placeholder="Épicerie, bar…" />
            <Field label="Téléphone" value={c.telephone} onChange={(v) => set("telephone", v)} inputMode="tel" placeholder="034 00 000 00" />
            <Field label="Quartier" value={c.adresse} onChange={(v) => set("adresse", v)} placeholder="Adresse / quartier" />
            <SelectField label="Type" value={c.type} onChange={(v) => { set("type", v); set("tarif", v === "particulier" ? "detail" : "gros"); }} options={Object.entries(TYPES_CLIENT).map(([value, label]) => ({ value: value as Client["type"], label }))} />
            <SelectField label="Tarif" value={c.tarif} onChange={(v) => set("tarif", v)} options={[{ value: "gros", label: "Grossiste" }, { value: "detail", label: "Détaillant" }]} />
          </Section>
          <Section title="Facultatif">
            <Field label="NIF" value={c.nif} onChange={(v) => set("nif", v)} />
            <Field label="STAT" value={c.stat} onChange={(v) => set("stat", v)} />
            {!existe && acteur.role === "admin" && <MoneyField label="Dette initiale" value={c.solde} onChange={(v) => set("solde", v)} />}
          </Section>
          {existe && acteur.role === "admin" && (
            <div className="px-4 pb-4">
              <Button full variant="gray" color="red" onClick={async () => {
                await sauverReference(acteur, "clients", { ...c, actif: false });
                toast.ok("Client archivé");
                onClose();
              }}>Archiver ce client</Button>
            </div>
          )}
        </>
      )}
    </Sheet>
  );
}

