"use client";

import { CircleCheck, Package, Undo2, Users } from "lucide-react";
import { useState } from "react";
import { ClientPicker, soldeTexte } from "@/components/ClientPicker";
import { DocActions } from "@/components/DocActions";
import { ecran } from "@/components/Garde";
import { Button, Empty, LargeTitle, Row, Section, Segmented, Sheet, Stepper, confirmer, cx, toast } from "@/components/ui";
import { calculerRetour, texteSituation, valeurCompte } from "@/lib/calc";
import { useCartes, useClients, useCompte, useEmballages, useEntreprise } from "@/lib/hooks";
import { ar } from "@/lib/money";
import { enregistrerRetour } from "@/lib/ops";
import { pdfRetour } from "@/lib/pdf";
import { useActeur } from "@/lib/session";
import type { Client, Retour } from "@/lib/types";
import { cible } from "@/lib/util";

export default ecran(PageRetour);

function PageRetour() {
  const acteur = useActeur();
  const clients = useClients();
  const { emballages } = useCartes();
  const types = useEmballages().filter((e) => e.est_consigne && e.actif);
  const entreprise = useEntreprise();
  const [clientId, setClientId] = useState<string | null>(() => cible.prendre());
  const [pick, setPick] = useState(false);
  const [saisie, setSaisie] = useState<Record<string, { rendus: number; achetes: number }>>({});
  const [mode, setMode] = useState<"especes" | "compte">("especes");
  const [busy, setBusy] = useState(false);
  const [fait, setFait] = useState<{ r: Retour; client: Client } | null>(null);

  const client = clients.find((c) => c.id === clientId) ?? null;
  const compte = useCompte(clientId);
  const saisies = types.map((e) => ({ emballage_id: e.id, rendus: saisie[e.id]?.rendus ?? 0, achetes: saisie[e.id]?.achetes ?? 0 }));
  const r = calculerRetour(saisies, emballages, compte);
  const set = (id: string, k: "rendus" | "achetes", v: number) =>
    setSaisie((x) => ({ ...x, [id]: { rendus: x[id]?.rendus ?? 0, achetes: x[id]?.achetes ?? 0, [k]: v } }));

  const toutRendre = () => setSaisie(Object.fromEntries(types.map((e) => [e.id, { rendus: Math.max(0, compte[e.id] ?? 0), achetes: 0 }])));
  const toutAcheter = () => setSaisie(Object.fromEntries(types.map((e) => [e.id, { rendus: 0, achetes: Math.max(0, compte[e.id] ?? 0) }])));

  async function valider() {
    if (!client) return;
    let autoriser = false;
    if (r.depassements.length) {
      autoriser = await confirmer(
        "Plus que dû",
        `${client.nom} rapporte plus d'emballages qu'il n'en doit (${r.depassements.map((d) => `${d.nom} : ${d.detenu} dus`).join(", ")}). Son compte deviendra négatif.`,
        "Confirmer",
      );
      if (!autoriser) return;
    }
    setBusy(true);
    try {
      const ret = await enregistrerRetour(acteur, { client_id: client.id, saisies, mode, autoriserNegatif: autoriser });
      toast.ok(`Retour ${ret.numero} enregistré`);
      setFait({ r: ret, client });
      setSaisie({});
    } catch (e) {
      toast.err(e instanceof Error ? e.message : "Erreur");
    } finally {
      setBusy(false);
    }
  }

  const s = client ? soldeTexte(client.solde) : null;
  return (
    <div className="pb-6">
      <LargeTitle title="Retour d'emballages" subtitle="Déconsignation, casse et achat d'emballages" />
      <div className="lg:grid lg:grid-cols-[1fr_400px] lg:gap-6">
        <div className="min-w-0">
          <Section title="Client">
            <Row
              icon={<Users size={17} />}
              iconBg={client ? "var(--indigo)" : "#8e8e93"}
              title={client?.nom ?? "Choisir un client"}
              subtitle={client ? `Emballages détenus : ${ar(valeurCompte(compte, emballages))}` : "Seuls les clients enregistrés ont un compte emballage"}
              value={s && <span className="text-[13px]" style={{ color: s.color }}>{s.txt}</span>}
              chevron
              onClick={() => setPick(true)}
            />
          </Section>

          {!client ? (
            <Empty icon={<Undo2 size={44} />} title="Choisissez un client" text="Le système affichera ce qu'il doit encore." />
          ) : (
            <>
              <div className="mx-4 mb-3 flex gap-2 md:mx-0">
                <Button size="sm" variant="tinted" onClick={toutRendre}>Tout rendre</Button>
                <Button size="sm" variant="tinted" color="orange" onClick={toutAcheter}>Le client garde tout (achat)</Button>
                <Button size="sm" variant="plain" onClick={() => setSaisie({})}>Effacer</Button>
              </div>
              {types.map((e) => {
                const detenu = compte[e.id] ?? 0;
                const v = saisie[e.id] ?? { rendus: 0, achetes: 0 };
                const reste = detenu - v.rendus - v.achetes;
                return (
                  <Section
                    key={e.id}
                    title={e.nom}
                    footer={`Consigne ${ar(e.consigne)} · prix d'achat ${ar(e.prix_vente)} (le client paie ${ar(e.prix_vente - e.consigne)} de plus par emballage manquant).`}
                  >
                    <Row icon={<Package size={16} />} iconBg={detenu ? "var(--orange)" : "#8e8e93"} title="Doit encore" value={<span className="font-semibold text-label">{detenu}</span>} />
                    <div className="flex min-h-[60px] items-center justify-between border-b border-sep px-4">
                      <div>
                        <p>Rendus en bon état</p>
                        {v.rendus > 0 && <p className="text-[13px] text-green tabular">Remboursé {ar(v.rendus * e.consigne)}</p>}
                      </div>
                      <Stepper size="lg" value={v.rendus} onChange={(n) => set(e.id, "rendus", n)} />
                    </div>
                    <div className="flex min-h-[60px] items-center justify-between border-b border-sep px-4">
                      <div>
                        <p>Cassés / manquants / gardés</p>
                        {v.achetes > 0 && <p className="text-[13px] text-red tabular">À payer {ar(v.achetes * (e.prix_vente - e.consigne))}</p>}
                      </div>
                      <Stepper size="lg" value={v.achetes} onChange={(n) => set(e.id, "achetes", n)} />
                    </div>
                    <Row title="Restera dû" value={<span className={cx("font-semibold", reste < 0 ? "text-red" : "text-label")}>{reste}</span>} />
                  </Section>
                );
              })}
            </>
          )}
        </div>

        {client && (
          <div className="min-w-0 lg:sticky lg:top-6 lg:self-start">
            <Section title="Règlement">
              <div className="p-3">
                <Segmented value={mode} onChange={setMode} options={[
                  { value: "especes", label: "Espèces" },
                  { value: "compte", label: "Sur le compte client" },
                ]} />
              </div>
            </Section>
            <Section title="Récapitulatif" footer={texteSituation(r.situation, emballages).replace("Vous détenez encore", "Après l'opération, le client détiendra")}>
              <Row title="Consigne remboursée" value={ar(r.total_rembourse)} />
              <Row title="Emballages achetés (−)" value={ar(-r.total_achat)} />
              <div className="flex items-center justify-between bg-fill px-4 py-3">
                <span className="font-semibold">{r.net >= 0 ? "À rembourser" : "Le client paie"}</span>
                <span className="text-[22px] font-bold tabular">{ar(Math.abs(r.net))}</span>
              </div>
              {mode === "compte" && <Row title="Solde après" value={soldeTexte(client.solde - r.net).txt} />}
            </Section>
            <div className="mx-4 md:mx-0">
              <Button full size="lg" color="orange" disabled={busy || !r.lignes.length} onClick={() => void valider()}>
                {busy ? "Enregistrement…" : "Valider le retour"}
              </Button>
            </div>
          </div>
        )}
      </div>

      <ClientPicker open={pick} onClose={() => setPick(false)} passager={false} onPick={(c) => { setClientId(c?.id ?? null); setSaisie({}); }} />
      <Sheet open={!!fait} onClose={() => setFait(null)} title="Retour enregistré">
        {fait && (
          <div className="px-4 pb-6">
            <div className="mb-5 flex flex-col items-center text-center">
              <CircleCheck size={56} className="anim-pop mb-2 text-orange" />
              <p className="text-[20px] font-bold">{fait.r.numero}</p>
              <p className="text-label-2">
                {fait.r.mode === "compte"
                  ? `${fait.r.net >= 0 ? "Crédité sur le compte" : "Ajouté à la dette"} : ${ar(Math.abs(fait.r.net))}`
                  : `${fait.r.net >= 0 ? "Remboursé en espèces" : "Payé par le client"} : ${ar(Math.abs(fait.r.net))}`}
              </p>
            </div>
            <DocActions
              generer={(f) => pdfRetour(fait.r, { entreprise, client: fait.client, emballages }, f)}
              nomFichier={fait.r.numero}
              texte={`Reçu de retour ${fait.r.numero} — ${fait.r.net >= 0 ? "remboursé" : "payé"} ${ar(Math.abs(fait.r.net), " ")}`}
              telephone={fait.client.telephone}
            />
            <Button full size="lg" className="mt-4" onClick={() => setFait(null)}>Terminé</Button>
          </div>
        )}
      </Sheet>
    </div>
  );
}
