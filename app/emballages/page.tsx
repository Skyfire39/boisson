"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Boxes, Package, Plus, Store, Tag, TriangleAlert, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ecran } from "@/components/Garde";
import { PrixEmballages } from "@/components/PrixEmballages";
import {
  Badge, Button, Field, LargeTitle, MoneyField, Row, Section, Segmented, SelectField, Sheet, Toggle, toast,
} from "@/components/ui";
import { db, maintenant, uid } from "@/lib/db";
import { useClients, useEmballages, useTousComptes } from "@/lib/hooks";
import { ar, nombre } from "@/lib/money";
import { sauverReference } from "@/lib/ops";
import { useActeur } from "@/lib/session";
import type { Emballage, TypeEmballageKind } from "@/lib/types";
import { cible } from "@/lib/util";

export default ecran(PageEmballages);

const KINDS: Record<TypeEmballageKind, string> = {
  bouteille: "Bouteille", cageot: "Cageot / casier", fut: "Fût", bonbonne: "Bonbonne", autre: "Autre",
};

function PageEmballages() {
  const acteur = useActeur();
  const router = useRouter();
  const types = useEmballages();
  const comptes = useTousComptes();
  const clients = useClients();
  const comptesFournisseur = useLiveQuery(() => db.comptesFournisseur.toArray(), []) ?? [];
  const [vue, setVue] = useState<"stock" | "clients" | "types">("stock");
  const [edition, setEdition] = useState<Emballage | null>(null);
  const [prix, setPrix] = useState(false);
  const admin = acteur.role === "admin";
  const consignes = types.filter((e) => e.est_consigne);

  const chezClients = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of comptes) m.set(c.emballage_id, (m.get(c.emballage_id) ?? 0) + c.quantite);
    return m;
  }, [comptes]);
  const valeurTotale = consignes.reduce((t, e) => t + (chezClients.get(e.id) ?? 0) * e.consigne, 0);

  const parClient = useMemo(() => {
    const em = new Map(types.map((e) => [e.id, e]));
    return clients
      .map((c) => {
        const lignes = comptes.filter((x) => x.client_id === c.id && x.quantite !== 0 && em.get(x.emballage_id)?.est_consigne);
        return { c, lignes, valeur: lignes.reduce((t, l) => t + l.quantite * (em.get(l.emballage_id)?.consigne ?? 0), 0) };
      })
      .filter((x) => x.lignes.length)
      .sort((a, b) => b.valeur - a.valeur);
  }, [clients, comptes, types]);

  const nouveau = () => setEdition({
    id: uid(), nom: "", kind: "bouteille", est_consigne: true, consigne: 0, prix_vente: 0, places: null,
    stock_vide: 0, seuil_alerte: 0, actif: true, updated_at: maintenant(),
  });

  return (
    <div className="pb-6">
      <LargeTitle title="Emballages" right={<Button size="sm" color="orange" onClick={() => router.push("/retour")}><Undo2 size={16} /> Retour</Button>} />
      <div className="mx-4 mb-4 md:mx-0">
        <Segmented value={vue} onChange={setVue} options={[
          { value: "stock", label: "Stock" },
          { value: "clients", label: "Chez les clients" },
          { value: "types", label: "Types et prix" },
        ]} />
      </div>

      {vue === "stock" && (
        <>
          <div className="mx-4 mb-6 grid grid-cols-2 gap-2.5 md:mx-0 md:grid-cols-4">
            <Tuile label="Valeur chez les clients" valeur={ar(valeurTotale)} couleur="var(--orange)" />
            <Tuile label="Vides en magasin" valeur={nombre(consignes.reduce((t, e) => t + e.stock_vide, 0))} />
            <Tuile label="Emballages chez clients" valeur={nombre(consignes.reduce((t, e) => t + (chezClients.get(e.id) ?? 0), 0))} />
            <Tuile label="Clients concernés" valeur={String(parClient.length)} />
          </div>
          <Section title="Par type" footer="Les emballages jetables ne sont ni consignés ni suivis.">
            {consignes.map((e) => {
              const bas = e.stock_vide <= e.seuil_alerte;
              const fournisseur = comptesFournisseur.filter((c) => c.emballage_id === e.id).reduce((t, c) => t + c.quantite, 0);
              return (
                <Row
                  key={e.id}
                  icon={bas ? <TriangleAlert size={16} /> : <Package size={16} />}
                  iconBg={bas ? "var(--red)" : "var(--teal)"}
                  title={e.nom}
                  subtitle={`Vides : ${e.stock_vide} · chez clients : ${chezClients.get(e.id) ?? 0}${fournisseur ? ` · dus au fournisseur : ${fournisseur}` : ""}`}
                  value={<span className="text-[15px]">{ar((chezClients.get(e.id) ?? 0) * e.consigne)}</span>}
                />
              );
            })}
          </Section>
        </>
      )}

      {vue === "clients" && (
        <Section title={`${parClient.length} clients détiennent des emballages`}>
          {parClient.map(({ c, lignes, valeur }) => (
            <Row key={c.id} icon={<Store size={16} />} iconBg="var(--indigo)" title={c.nom} chevron
              onClick={() => { cible.poser(c.id); router.push("/retour"); }}
              value={<span className="font-semibold text-orange">{ar(valeur)}</span>}
            >
              <div className="mt-1 flex flex-wrap gap-1">
                {lignes.map((l) => (
                  <Badge key={l.emballage_id} color={l.quantite < 0 ? "red" : "orange"}>
                    {l.quantite} × {types.find((t) => t.id === l.emballage_id)?.nom}
                  </Badge>
                ))}
              </div>
            </Row>
          ))}
        </Section>
      )}

      {vue === "types" && admin && (
        <div className="mx-4 mb-4 md:mx-0">
          <Button full variant="tinted" onClick={() => setPrix(true)}><Tag size={17} /> Modifier les prix des emballages</Button>
        </div>
      )}
      {vue === "types" && (
        <Section
          footer={admin ? "Touchez un type pour modifier son nom, sa nature ou ses prix." : "Seul l'administrateur peut modifier les prix."}
          title="Types d'emballage"
          action={acteur.role === "admin" ? <button onClick={nouveau} className="flex items-center gap-1 text-[15px] text-blue"><Plus size={16} /> Ajouter</button> : undefined}
        >
          {types.map((e) => (
            <Row
              key={e.id}
              icon={<Boxes size={16} />}
              iconBg={e.est_consigne ? "var(--teal)" : "#8e8e93"}
              title={e.nom}
              subtitle={e.est_consigne ? `${KINDS[e.kind]} · achat définitif ${ar(e.prix_vente)}${e.places ? ` · ${e.places} places` : ""}` : "Jetable — non consigné"}
              value={e.est_consigne ? ar(e.consigne) : "—"}
              chevron={acteur.role === "admin"}
              onClick={acteur.role === "admin" ? () => setEdition(e) : undefined}
            />
          ))}
        </Section>
      )}

      <FormEmballage e={edition} onClose={() => setEdition(null)} />
      {admin && <PrixEmballages open={prix} onClose={() => setPrix(false)} />}
    </div>
  );
}

function Tuile({ label, valeur, couleur }: { label: string; valeur: string; couleur?: string }) {
  return (
    <div className="rounded-xl bg-card p-3.5 shadow-card">
      <p className="text-[13px] text-label-2">{label}</p>
      <p className="mt-0.5 text-[22px] font-bold tabular" style={{ color: couleur }}>{valeur}</p>
    </div>
  );
}

function FormEmballage({ e, onClose }: { e: Emballage | null; onClose: () => void }) {
  const acteur = useActeur();
  const [x, setX] = useState<Emballage | null>(null);
  const [base, setBase] = useState<string | null>(null);
  if (e && e.id !== base) { setBase(e.id); setX(e); }
  if (!e && base) { setBase(null); setX(null); }
  const existe = useLiveQuery(() => (e ? db.emballages.get(e.id) : undefined), [e?.id]);
  const set = <K extends keyof Emballage>(k: K, v: Emballage[K]) => setX((y) => (y ? { ...y, [k]: v } : y));
  return (
    <Sheet open={!!e && !!x} onClose={onClose} title={existe ? "Modifier l'emballage" : "Nouvel emballage"}
      footer={<Button full size="lg" disabled={!x?.nom.trim()} onClick={async () => {
        if (!x) return;
        try {
          await sauverReference(acteur, "emballages", { ...x, consigne: x.est_consigne ? x.consigne : 0 });
          toast.ok("Emballage enregistré");
          onClose();
        } catch (err) { toast.err(err instanceof Error ? err.message : "Erreur"); }
      }}>Enregistrer</Button>}>
      {x && (
        <>
          <Section>
            <Field label="Nom" value={x.nom} onChange={(v) => set("nom", v)} placeholder="Bouteille verre GM 65 cl" />
            <SelectField label="Nature" value={x.kind} onChange={(v) => set("kind", v)} options={Object.entries(KINDS).map(([value, label]) => ({ value: value as TypeEmballageKind, label }))} />
            <Toggle label="Consigné" checked={x.est_consigne} onChange={(v) => set("est_consigne", v)} />
          </Section>
          {x.est_consigne && (
            <Section footer="Le prix d'achat définitif s'applique quand le client garde, casse ou perd l'emballage.">
              <MoneyField label="Consigne" value={x.consigne} onChange={(v) => set("consigne", v)} />
              <MoneyField label="Prix d'achat définitif" value={x.prix_vente} onChange={(v) => set("prix_vente", v)} />
              {x.kind === "cageot" && <Field label="Places" value={x.places ?? ""} inputMode="numeric" onChange={(v) => set("places", parseInt(v) || null)} />}
              <Field label="Seuil d'alerte (vides)" value={x.seuil_alerte} inputMode="numeric" onChange={(v) => set("seuil_alerte", parseInt(v) || 0)} />
              {!existe && <Field label="Vides en stock" value={x.stock_vide} inputMode="numeric" onChange={(v) => set("stock_vide", parseInt(v) || 0)} />}
            </Section>
          )}
        </>
      )}
    </Sheet>
  );
}
