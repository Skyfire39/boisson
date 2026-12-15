"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Building2, Camera, Database, Download, Tag, FileSpreadsheet, KeyRound, Upload, User, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ecran } from "@/components/Garde";
import { PrixEmballages } from "@/components/PrixEmballages";
import { Button, Field, LargeTitle, Row, Section, SelectField, Sheet, Toggle, confirmer, toast } from "@/components/ui";
import { db, maintenant, uid } from "@/lib/db";
import { useEntreprise } from "@/lib/hooks";
import { sauverReference } from "@/lib/ops";
import { LIBELLE_MODE } from "@/lib/pdf";
import { hacher, useActeur } from "@/lib/session";
import { modeEnLigne } from "@/lib/supabase";
import type { Entreprise, Role, Utilisateur } from "@/lib/types";
import { exporterCsv, imageEnDataUrl, restaurer, sauvegarder } from "@/lib/util";

export default ecran(PageParametres, "admin");

const jour = () => new Date().toISOString().slice(0, 10);

function PageParametres() {
  const router = useRouter();
  const [prix, setPrix] = useState(false);
  return (
    <div className="pb-6">
      <LargeTitle title="Paramètres" />
      <div className="lg:grid lg:grid-cols-2 lg:gap-x-6">
        <div className="min-w-0">
          <FicheEntreprise />
          <Section title="Emballages">
            <Row icon={<Tag size={16} />} iconBg="var(--orange)" title="Prix des emballages" subtitle="Consigne et prix d'achat définitif" chevron onClick={() => setPrix(true)} />
            <Row icon={<Database size={16} />} iconBg="var(--teal)" title="Types d'emballage" chevron onClick={() => router.push("/emballages")} />
          </Section>
        </div>
        <div className="min-w-0">
          <Utilisateurs />
          <Exports />
          <Sauvegarde />
        </div>
      </div>
      <PrixEmballages open={prix} onClose={() => setPrix(false)} />
    </div>
  );
}

function FicheEntreprise() {
  const acteur = useActeur();
  const e = useEntreprise();
  const [x, setX] = useState<Entreprise | null>(null);
  const v: Entreprise = x ?? e ?? {
    id: "entreprise", nom: "", adresse: "", telephone: "", email: "", nif: "", stat: "", rcs: "", logo: null, pied_facture: "", updated_at: maintenant(),
  };
  const set = <K extends keyof Entreprise>(k: K, val: Entreprise[K]) => setX({ ...v, [k]: val });
  return (
    <>
      <Section title="Entreprise (en-tête des factures)">
        <div className="flex items-center gap-4 border-b border-sep px-4 py-3">
          <label className="pressable relative flex h-16 w-16 cursor-pointer items-center justify-center overflow-hidden rounded-[14px] bg-fill text-label-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {v.logo ? <img src={v.logo} alt="Logo" className="h-full w-full object-contain" /> : <Camera size={24} />}
            <input type="file" accept="image/*" className="hidden" onChange={async (ev) => {
              const f = ev.target.files?.[0];
              if (f) set("logo", await imageEnDataUrl(f, 400));
            }} />
          </label>
          <div className="text-[13px] text-label-2">Logo affiché en haut des factures A4.{v.logo && <button className="ml-2 text-red" onClick={() => set("logo", null)}>Retirer</button>}</div>
        </div>
        <Field label="Nom" value={v.nom} onChange={(s) => set("nom", s)} />
        <Field label="Adresse" value={v.adresse} onChange={(s) => set("adresse", s)} />
        <Field label="Téléphone" value={v.telephone} onChange={(s) => set("telephone", s)} inputMode="tel" />
        <Field label="E-mail" value={v.email} onChange={(s) => set("email", s)} inputMode="email" />
        <Field label="NIF" value={v.nif} onChange={(s) => set("nif", s)} />
        <Field label="STAT" value={v.stat} onChange={(s) => set("stat", s)} />
        <Field label="RCS" value={v.rcs} onChange={(s) => set("rcs", s)} />
        <Field label="Pied de facture" value={v.pied_facture} onChange={(s) => set("pied_facture", s)} />
      </Section>
      <div className="mx-4 mb-6 md:mx-0">
        <Button full disabled={!x} onClick={async () => {
          await sauverReference(acteur, "entreprise", v);
          setX(null);
          toast.ok("Informations enregistrées");
        }}><Building2 size={18} /> Enregistrer l&apos;entreprise</Button>
      </div>
    </>
  );
}

function Utilisateurs() {
  const acteur = useActeur();
  const users = useLiveQuery(() => db.utilisateurs.toArray(), []) ?? [];
  const [edition, setEdition] = useState<Utilisateur | null>(null);
  const [pin, setPin] = useState("");
  return (
    <>
      <Section
        title="Utilisateurs"
        footer={modeEnLigne ? "Créez les comptes dans Supabase (Authentication → Users) ; ils apparaissent ici comme vendeurs." : "Le vendeur ne voit pas les marges et ne peut pas modifier les prix."}
        action={!modeEnLigne ? <button className="flex items-center gap-1 text-[15px] text-blue" onClick={() => { setPin(""); setEdition({ id: uid(), nom: "", role: "vendeur", actif: true, updated_at: maintenant() }); }}><UserPlus size={16} /> Ajouter</button> : undefined}
      >
        {users.map((u) => (
          <Row key={u.id} icon={<User size={16} />} iconBg={u.role === "admin" ? "var(--blue)" : "#8e8e93"} title={u.nom}
            subtitle={`${u.role === "admin" ? "Administrateur" : "Vendeur"}${u.actif ? "" : " · désactivé"}`} chevron
            onClick={() => { setPin(""); setEdition(u); }} />
        ))}
      </Section>
      <Sheet open={!!edition} onClose={() => setEdition(null)} title={edition?.nom || "Nouvel utilisateur"}
        footer={<Button full size="lg" disabled={!edition?.nom.trim() || (!modeEnLigne && !edition?.pin && pin.length !== 4)} onClick={async () => {
          if (!edition) return;
          if (edition.id === acteur.id && (edition.role !== "admin" || !edition.actif)) {
            toast.err("Vous ne pouvez pas retirer vos propres droits d'administrateur.");
            return;
          }
          if (modeEnLigne) {
            await sauverReference(acteur, "utilisateurs", edition as never);
          } else {
            await db.utilisateurs.put({ ...edition, nom: edition.nom.trim(), pin: pin.length === 4 ? await hacher(pin) : edition.pin, updated_at: maintenant() });
          }
          toast.ok("Utilisateur enregistré");
          setEdition(null);
        }}>Enregistrer</Button>}>
        {edition && (
          <Section>
            <Field label="Nom" value={edition.nom} onChange={(s) => setEdition({ ...edition, nom: s })} />
            <SelectField<Role> label="Rôle" value={edition.role} onChange={(r) => setEdition({ ...edition, role: r })} options={[{ value: "admin", label: "Administrateur" }, { value: "vendeur", label: "Vendeur" }]} />
            {!modeEnLigne && <Field label={edition.pin ? "Nouveau code" : "Code (4 chiffres)"} value={pin} inputMode="numeric" type="password" onChange={(s) => setPin(s.replace(/\D/g, "").slice(0, 4))} placeholder={edition.pin ? "Inchangé" : "0000"} />}
            <Toggle label="Actif" checked={edition.actif} onChange={(a) => setEdition({ ...edition, actif: a })} />
          </Section>
        )}
      </Sheet>
    </>
  );
}

function Exports() {
  const exp = async (quoi: string) => {
    const [emb, clients, comptes] = await Promise.all([db.emballages.toArray(), db.clients.toArray(), db.comptes.toArray()]);
    const E = new Map(emb.map((e) => [e.id, e]));
    const C = new Map(clients.map((c) => [c.id, c]));
    if (quoi === "ventes") {
      const v = await db.ventes.orderBy("date").toArray();
      exporterCsv(`ventes-${jour()}.csv`, v.map((x) => ({
        numero: x.numero, date: new Date(x.date).toLocaleString("fr-FR"), client: x.client_nom, liquide: x.total_liquide, remise: x.remise,
        consigne: x.consigne, emballages_achetes: x.emballages_achetes, vides_rendus: x.deconsigne, net: x.net, paye: x.paye,
        mode: LIBELLE_MODE[x.mode_paiement], reste_du: x.reste, vendeur: x.user_nom,
      })));
    }
    if (quoi === "lignes") {
      const v = await db.ventes.orderBy("date").toArray();
      exporterCsv(`lignes-ventes-${jour()}.csv`, v.flatMap((x) => x.lignes.map((l) => ({
        numero: x.numero, date: new Date(x.date).toLocaleString("fr-FR"), client: x.client_nom, produit: l.designation,
        mode: l.mode, quantite: l.quantite, unites: l.unites, prix_unitaire: l.prix_unitaire, total: l.total,
      }))));
    }
    if (quoi === "clients") {
      exporterCsv(`clients-${jour()}.csv`, clients.map((c) => ({
        nom: c.nom, telephone: c.telephone, adresse: c.adresse, type: c.type, tarif: c.tarif, nif: c.nif, stat: c.stat,
        solde: c.solde, valeur_emballages: comptes.filter((x) => x.client_id === c.id).reduce((t, x) => t + x.quantite * (E.get(x.emballage_id)?.consigne ?? 0), 0),
        actif: c.actif ? "oui" : "non",
      })));
    }
    if (quoi === "comptes") {
      exporterCsv(`comptes-emballages-${jour()}.csv`, comptes.filter((x) => x.quantite !== 0).map((x) => ({
        client: C.get(x.client_id)?.nom ?? x.client_id, emballage: E.get(x.emballage_id)?.nom ?? x.emballage_id,
        quantite: x.quantite, consigne_unitaire: E.get(x.emballage_id)?.consigne ?? 0,
        valeur: x.quantite * (E.get(x.emballage_id)?.consigne ?? 0),
      })));
    }
    if (quoi === "mouvements") {
      const m = await db.mouvements.orderBy("date").toArray();
      exporterCsv(`mouvements-stock-${jour()}.csv`, m.map((x) => ({
        date: new Date(x.date).toLocaleString("fr-FR"), type: x.type, article: x.cible_nom, variation: x.delta, stock_apres: x.stock_apres,
        document: x.document, note: x.note, utilisateur: x.user_nom,
      })));
    }
    toast.ok("Export prêt");
  };
  return (
    <Section title="Export Excel (CSV)" footer="Fichiers CSV avec séparateur « ; », ouverts directement par Excel.">
      {[
        ["ventes", "Ventes"], ["lignes", "Détail des ventes (lignes)"], ["clients", "Clients et soldes"],
        ["comptes", "Comptes emballages"], ["mouvements", "Mouvements de stock"],
      ].map(([k, l]) => (
        <Row key={k} icon={<FileSpreadsheet size={16} />} iconBg="var(--green)" title={l} value={<Download size={17} className="text-blue" />} onClick={() => void exp(k)} />
      ))}
    </Section>
  );
}

function Sauvegarde() {
  return (
    <Section title="Sauvegarde" footer={modeEnLigne ? "Les données sont aussi sauvegardées dans Supabase. La restauration remplace les données de cet appareil." : "Les données sont stockées sur cet appareil. Sauvegardez régulièrement."}>
      <Row icon={<Download size={16} />} iconBg="var(--blue)" title="Télécharger une sauvegarde" onClick={() => void sauvegarder()} />
      <label className="block cursor-pointer">
        <Row icon={<Upload size={16} />} iconBg="var(--orange)" title="Restaurer une sauvegarde" />
        <input type="file" accept="application/json" className="hidden" onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          if (!(await confirmer("Restaurer ?", "Toutes les données actuelles de cet appareil seront remplacées par la sauvegarde.", "Restaurer", true))) return;
          try {
            await restaurer(f);
            toast.ok("Sauvegarde restaurée");
            setTimeout(() => location.reload(), 600);
          } catch (err) { toast.err(err instanceof Error ? err.message : "Erreur"); }
        }} />
      </label>
      {!modeEnLigne && (
        <Row icon={<KeyRound size={16} />} iconBg="var(--red)" title="Réinitialiser avec les données de démo" destructive onClick={async () => {
          if (!(await confirmer("Tout effacer ?", "Toutes les données de cet appareil seront supprimées et remplacées par les données de démonstration. Action irréversible.", "Effacer", true))) return;
          await db.delete();
          localStorage.clear();
          location.reload();
        }} />
      )}
    </Section>
  );
}
