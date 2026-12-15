"use client";

import { useLiveQuery } from "dexie-react-hooks";
import {
  ArrowDownLeft, Banknote, Package, Pencil, Phone, Receipt, ShoppingCart, Store, Undo2, UserPlus, Users,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { TYPES_CLIENT, soldeTexte } from "@/components/ClientPicker";
import { FormClient } from "@/components/FormClient";
import { DocumentSheet, type DocRef } from "@/components/DocumentSheet";
import { ecran } from "@/components/Garde";
import {
  Button, Empty, Field, LargeTitle, MoneyField, Row, SearchBar, Section, Segmented, Sheet, Stepper, confirmer, cx, toast,
} from "@/components/ui";
import { valeurCompte } from "@/lib/calc";
import { db, maintenant, uid } from "@/lib/db";
import { useCartes, useClients, useCompte, useEmballages, useTousComptes } from "@/lib/hooks";
import { ar } from "@/lib/money";
import { enregistrerPaiement, reprendreCompte, type Acteur } from "@/lib/ops";
import { LIBELLE_MODE } from "@/lib/pdf";
import { useActeur } from "@/lib/session";
import type { Client, ModePaiement, Paiement } from "@/lib/types";
import { cible, dateHeure } from "@/lib/util";

export default ecran(PageClients);

type Filtre = "tous" | "argent" | "emballages";

function PageClients() {
  const clients = useClients();
  const comptes = useTousComptes();
  const { emballages } = useCartes();
  const [q, setQ] = useState("");
  const [filtre, setFiltre] = useState<Filtre>("tous");
  const [selection, setSelection] = useState<string | null>(null);
  const [edition, setEdition] = useState<Client | null>(null);

  const valeurs = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of comptes) {
      const e = emballages.get(c.emballage_id);
      if (e?.est_consigne) m.set(c.client_id, (m.get(c.client_id) ?? 0) + c.quantite * e.consigne);
    }
    return m;
  }, [comptes, emballages]);

  const liste = useMemo(() => {
    const s = q.trim().toLowerCase();
    let l = clients.filter((c) => c.actif && (!s || `${c.nom} ${c.telephone} ${c.adresse}`.toLowerCase().includes(s)));
    if (filtre === "argent") l = l.filter((c) => c.solde > 0).sort((a, b) => b.solde - a.solde);
    if (filtre === "emballages") l = l.filter((c) => (valeurs.get(c.id) ?? 0) > 0).sort((a, b) => (valeurs.get(b.id) ?? 0) - (valeurs.get(a.id) ?? 0));
    return l;
  }, [clients, q, filtre, valeurs]);

  const nouveau = () =>
    setEdition({ id: uid(), nom: "", telephone: "", adresse: "", type: "epicerie", tarif: "gros", nif: "", stat: "", solde: 0, actif: true, updated_at: maintenant() });

  const choisi = clients.find((c) => c.id === selection);

  return (
    <div>
      <LargeTitle title="Clients" right={<Button size="sm" variant="tinted" onClick={nouveau}><UserPlus size={16} /> Nouveau</Button>} />
      <div className="lg:grid lg:grid-cols-[380px_1fr] lg:gap-6">
        <div className="min-w-0">
          <SearchBar value={q} onChange={setQ} placeholder="Nom, téléphone, quartier" />
          <div className="mx-4 mb-4 md:mx-0">
            <Segmented value={filtre} onChange={setFiltre} options={[
              { value: "tous", label: "Tous" },
              { value: "argent", label: "Doivent de l'argent" },
              { value: "emballages", label: "Doivent des emb." },
            ]} />
          </div>
          <Section>
            {liste.length === 0 && <Empty icon={<Users size={40} />} title="Aucun client" />}
            {liste.map((c) => {
              const s = soldeTexte(c.solde);
              const v = valeurs.get(c.id) ?? 0;
              return (
                <Row
                  key={c.id}
                  icon={<Store size={17} />}
                  iconBg="var(--indigo)"
                  title={c.nom}
                  subtitle={`${TYPES_CLIENT[c.type]} · ${c.adresse}${v ? ` · emb. ${ar(v)}` : ""}`}
                  value={<span className="text-[13px]" style={{ color: s.color }}>{s.txt}</span>}
                  chevron
                  onClick={() => setSelection(c.id)}
                  className={cx(selection === c.id && "lg:bg-fill")}
                />
              );
            })}
          </Section>
        </div>
        <div className="hidden min-w-0 lg:block">
          {choisi ? <FicheClient client={choisi} onEdit={() => setEdition(choisi)} /> : (
            <Empty icon={<Users size={48} />} title="Sélectionnez un client" text="Compte emballage, solde et historique s'affichent ici." />
          )}
        </div>
      </div>

      {/* Téléphone : fiche en feuille modale */}
      <div className="lg:hidden">
        <Sheet open={!!choisi} onClose={() => setSelection(null)} title={choisi?.nom ?? ""} large>
          {choisi && <FicheClient client={choisi} onEdit={() => setEdition(choisi)} />}
        </Sheet>
      </div>
      <FormClient client={edition} onClose={() => setEdition(null)} />
    </div>
  );
}

function FicheClient({ client, onEdit }: { client: Client; onEdit: () => void }) {
  const acteur = useActeur();
  const router = useRouter();
  const compte = useCompte(client.id);
  const emballagesListe = useEmballages();
  const { emballages } = useCartes();
  const [payer, setPayer] = useState(false);
  const [reprise, setReprise] = useState(false);
  const [doc, setDoc] = useState<DocRef | null>(null);
  const s = soldeTexte(client.solde);
  const consignes = emballagesListe.filter((e) => e.est_consigne);

  const historique = useLiveQuery(async () => {
    const [v, r, p] = await Promise.all([
      db.ventes.where("client_id").equals(client.id).toArray(),
      db.retours.where("client_id").equals(client.id).toArray(),
      db.paiements.where("client_id").equals(client.id).toArray(),
    ]);
    return [
      ...v.map((doc) => ({ type: "vente" as const, doc })),
      ...r.map((doc) => ({ type: "retour" as const, doc })),
      ...p.map((doc) => ({ type: "paiement" as const, doc })),
    ].sort((a, b) => b.doc.date.localeCompare(a.doc.date));
  }, [client.id]) ?? [];

  const aller = (href: string) => {
    cible.poser(client.id);
    router.push(href);
  };

  return (
    <div className="pb-6">
      <div className="mx-4 mb-4 rounded-xl bg-card p-4 shadow-card md:mx-0">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[22px] font-bold leading-tight">{client.nom}</p>
            <p className="text-[15px] text-label-2">{TYPES_CLIENT[client.type]} · tarif {client.tarif === "gros" ? "grossiste" : "détaillant"}</p>
            <p className="text-[15px] text-label-2">{client.adresse}</p>
            {(client.nif || client.stat) && <p className="text-[13px] text-label-2">NIF {client.nif || "—"} · STAT {client.stat || "—"}</p>}
          </div>
          <button onClick={onEdit} aria-label="Modifier" className="pressable flex h-11 w-11 items-center justify-center rounded-full bg-fill text-blue"><Pencil size={18} /></button>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="rounded-[10px] bg-fill p-3">
            <p className="text-[12px] text-label-2">Solde</p>
            <p className="text-[17px] font-bold tabular" style={{ color: s.color }}>{s.txt}</p>
          </div>
          <div className="rounded-[10px] bg-fill p-3">
            <p className="text-[12px] text-label-2">Emballages détenus</p>
            <p className="text-[17px] font-bold tabular text-orange">{ar(valeurCompte(compte, emballages))}</p>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-2">
          {client.telephone && (
            <a href={`tel:${client.telephone.replace(/\s/g, "")}`} className="pressable flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-[10px] bg-fill text-[12px] text-blue"><Phone size={19} />Appeler</a>
          )}
          <button onClick={() => aller("/vente")} className="pressable flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-[10px] bg-fill text-[12px] text-blue"><ShoppingCart size={19} />Vente</button>
          <button onClick={() => aller("/retour")} className="pressable flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-[10px] bg-fill text-[12px] text-blue"><Undo2 size={19} />Retour</button>
          <button onClick={() => setPayer(true)} className="pressable flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-[10px] bg-fill text-[12px] text-blue"><Banknote size={19} />Paiement</button>
        </div>
      </div>

      <Section
        title="Compte emballage"
        action={acteur.role === "admin" ? <button className="text-[15px] text-blue" onClick={() => setReprise(true)}>Reprise</button> : undefined}
        footer="Emballages consignés en possession du client et leur valeur de consigne."
      >
        {consignes.map((e) => (
          <Row
            key={e.id}
            icon={<Package size={16} />}
            iconBg={compte[e.id] ? "var(--orange)" : "#8e8e93"}
            title={e.nom}
            subtitle={`${compte[e.id] ?? 0} × ${ar(e.consigne)}`}
            value={<span className={cx("font-semibold", (compte[e.id] ?? 0) < 0 ? "text-red" : "text-label")}>{ar((compte[e.id] ?? 0) * e.consigne)}</span>}
          />
        ))}
      </Section>

      <Section title="Historique">
        {historique.length === 0 && <Empty icon={<Receipt size={36} />} title="Aucune opération" />}
        {historique.slice(0, 100).map((h) => (
          <Row
            key={h.doc.id}
            icon={h.type === "vente" ? <ShoppingCart size={15} /> : h.type === "retour" ? <Undo2 size={15} /> : <ArrowDownLeft size={15} />}
            iconBg={h.type === "vente" ? "var(--green)" : h.type === "retour" ? "var(--orange)" : "var(--blue)"}
            title={h.doc.numero}
            subtitle={dateHeure(h.doc.date) + (h.type === "vente" && h.doc.reste > 0 ? ` · crédit ${ar(h.doc.reste)}` : h.type === "paiement" ? ` · ${LIBELLE_MODE[h.doc.mode]}` : "")}
            value={h.type === "vente" ? ar(h.doc.net) : h.type === "retour" ? ar(-h.doc.net) : ar(-h.doc.montant)}
            chevron
            onClick={() => setDoc(h as DocRef)}
          />
        ))}
      </Section>

      <PaiementSheet open={payer} onClose={() => setPayer(false)} client={client} acteur={acteur} onFait={(p) => setDoc({ type: "paiement", doc: p })} />
      <RepriseSheet open={reprise} onClose={() => setReprise(false)} client={client} acteur={acteur} compte={compte} />
      <DocumentSheet d={doc} onClose={() => setDoc(null)} />
    </div>
  );
}

function PaiementSheet({ open, onClose, client, acteur, onFait }: { open: boolean; onClose: () => void; client: Client; acteur: Acteur; onFait: (p: Paiement) => void }) {
  const [montant, setMontant] = useState(0);
  const [mode, setMode] = useState<ModePaiement>("especes");
  const [note, setNote] = useState("");
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Encaisser un paiement"
      footer={
        <Button full size="lg" color="green" disabled={montant <= 0} onClick={async () => {
          if (montant > Math.max(0, client.solde)) {
            const avoir = montant - Math.max(0, client.solde);
            const ok = await confirmer(
              "Montant supérieur à la dette",
              `${client.nom} doit ${ar(Math.max(0, client.solde))}. Les ${ar(avoir)} en plus seront gardés en avoir pour ses prochains achats.`,
              "Encaisser quand même",
            );
            if (!ok) return;
          }
          try {
            const p = await enregistrerPaiement(acteur, { client_id: client.id, montant, mode, note });
            toast.ok(`Paiement ${p.numero} enregistré`);
            setMontant(0);
            setNote("");
            onClose();
            onFait(p);
          } catch (e) {
            toast.err(e instanceof Error ? e.message : "Erreur");
          }
        }}>Encaisser {ar(montant)}</Button>
      }
    >
      <div className="mx-4 mb-4">
        <Segmented value={mode} onChange={setMode} options={(["especes", "mvola", "orange", "airtel"] as ModePaiement[]).map((m) => ({ value: m, label: LIBELLE_MODE[m].replace(" Money", "") }))} />
      </div>
      <Section footer={client.solde > 0 ? `Dette actuelle : ${ar(client.solde)}` : "Le client n'a pas de dette : le paiement crée un avoir."}>
        <MoneyField label="Montant" value={montant} onChange={setMontant} />
        <Field label="Note" value={note} onChange={setNote} placeholder="Facultatif" />
      </Section>
      {client.solde > 0 && (
        <div className="px-4"><Button variant="tinted" size="sm" onClick={() => setMontant(client.solde)}>Solder la dette ({ar(client.solde)})</Button></div>
      )}
    </Sheet>
  );
}

function RepriseSheet({ open, onClose, client, acteur, compte }: { open: boolean; onClose: () => void; client: Client; acteur: Acteur; compte: Record<string, number> }) {
  const emballages = useEmballages().filter((e) => e.est_consigne);
  const [q, setQ] = useState<Record<string, number>>({});
  const val = (id: string) => q[id] ?? compte[id] ?? 0;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Reprise du compte emballage"
      footer={<Button full size="lg" onClick={async () => {
        try {
          await reprendreCompte(acteur, client.id, Object.fromEntries(emballages.map((e) => [e.id, val(e.id)])));
          toast.ok("Compte mis à jour");
          setQ({});
          onClose();
        } catch (e) {
          toast.err(e instanceof Error ? e.message : "Erreur");
        }
      }}>Enregistrer</Button>}
    >
      <Section footer="Saisie initiale des emballages déjà détenus par le client (sans mouvement d'argent).">
        {emballages.map((e) => (
          <div key={e.id} className="flex min-h-[56px] items-center justify-between border-b border-sep px-4 last:border-0">
            <span className="text-[15px]">{e.nom}</span>
            <Stepper value={val(e.id)} onChange={(v) => setQ((x) => ({ ...x, [e.id]: v }))} />
          </div>
        ))}
      </Section>
    </Sheet>
  );
}
