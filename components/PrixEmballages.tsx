"use client";

// Modification groupée des prix des emballages consignés (administrateur).

import { useState } from "react";
import { useEmballages, useTousComptes } from "@/lib/hooks";
import { ar } from "@/lib/money";
import { sauverReference } from "@/lib/ops";
import { useActeur } from "@/lib/session";
import { Button, MoneyField, Section, Sheet, confirmer, toast } from "./ui";

type Prix = { consigne: number; prix_vente: number };

export function PrixEmballages({ open, onClose }: { open: boolean; onClose: () => void }) {
  const acteur = useActeur();
  const types = useEmballages().filter((e) => e.est_consigne && e.actif);
  const comptes = useTousComptes();
  const [saisie, setSaisie] = useState<Record<string, Prix>>({});
  const [busy, setBusy] = useState(false);

  const val = (id: string): Prix => {
    const e = types.find((t) => t.id === id)!;
    return saisie[id] ?? { consigne: e.consigne, prix_vente: e.prix_vente };
  };
  const set = (id: string, k: keyof Prix, v: number) => setSaisie((x) => ({ ...x, [id]: { ...val(id), [k]: v } }));
  const chezClients = (id: string) => comptes.filter((c) => c.emballage_id === id).reduce((t, c) => t + c.quantite, 0);
  const modifies = types.filter((e) => {
    const v = val(e.id);
    return v.consigne !== e.consigne || v.prix_vente !== e.prix_vente;
  });

  const fermer = () => {
    setSaisie({});
    onClose();
  };

  async function enregistrer() {
    const changementsConsigne = modifies.filter((e) => val(e.id).consigne !== e.consigne && chezClients(e.id) > 0);
    if (changementsConsigne.length) {
      const detail = changementsConsigne
        .map((e) => `${e.nom} : ${chezClients(e.id)} chez les clients, valeur ${ar(chezClients(e.id) * e.consigne)} → ${ar(chezClients(e.id) * val(e.id).consigne)}`)
        .join("\n");
      const ok = await confirmer(
        "Changer la consigne ?",
        `La nouvelle consigne s'applique aux prochaines ventes et aux prochains retours, y compris pour les emballages déjà chez les clients.\n${detail}`,
        "Appliquer",
      );
      if (!ok) return;
    }
    setBusy(true);
    try {
      for (const e of modifies) await sauverReference(acteur, "emballages", { ...e, ...val(e.id) });
      toast.ok(`${modifies.length} prix d'emballage mis à jour`);
      fermer();
    } catch (err) {
      toast.err(err instanceof Error ? err.message : "Erreur");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={fermer}
      title="Prix des emballages"
      large
      footer={
        <Button full size="lg" disabled={busy || modifies.length === 0} onClick={() => void enregistrer()}>
          {modifies.length ? `Enregistrer ${modifies.length} modification${modifies.length > 1 ? "s" : ""}` : "Aucune modification"}
        </Button>
      }
    >
      {types.map((e) => {
        const v = val(e.id);
        const n = chezClients(e.id);
        const change = v.consigne !== e.consigne || v.prix_vente !== e.prix_vente;
        return (
          <Section
            key={e.id}
            title={`${e.nom}${change ? " · modifié" : ""}`}
            footer={
              v.prix_vente < v.consigne
                ? "Attention : le prix d'achat est inférieur à la consigne, un emballage manquant serait remboursé au client."
                : `Un emballage manquant coûte ${ar(v.prix_vente - v.consigne)} de plus au client.${n ? ` ${n} chez les clients : ${ar(n * v.consigne)}.` : ""}`
            }
          >
            <MoneyField label="Consigne" value={v.consigne} onChange={(x) => set(e.id, "consigne", x)} />
            <MoneyField label="Prix d'achat définitif" value={v.prix_vente} onChange={(x) => set(e.id, "prix_vente", x)} />
          </Section>
        );
      })}
      <p className="px-8 pb-6 text-center text-[13px] text-label-2">
        Les factures déjà émises gardent leurs prix. Les emballages jetables n&apos;ont pas de prix.
      </p>
    </Sheet>
  );
}
