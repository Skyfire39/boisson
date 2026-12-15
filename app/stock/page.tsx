"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ArrowDownLeft, ArrowUpRight, Package, Truck, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { CATEGORIES } from "@/components/categories";
import { DocumentSheet, type DocRef } from "@/components/DocumentSheet";
import { ecran } from "@/components/Garde";
import {
  Button, Empty, Field, LargeTitle, Row, Section, Segmented, SelectField, Sheet, Stepper, cx, toast,
} from "@/components/ui";
import { calculerReception } from "@/lib/calc";
import { db, maintenant, uid } from "@/lib/db";
import { useCartes, useEmballages, useProduits } from "@/lib/hooks";
import { ar } from "@/lib/money";
import { ajusterStock, enregistrerReception, sauverReference } from "@/lib/ops";
import { useActeur } from "@/lib/session";
import type { TypeMouvement } from "@/lib/types";
import { dateHeure } from "@/lib/util";

export default ecran(PageStock);

const LIB_MVT: Record<TypeMouvement, string> = {
  vente: "Vente", retour_client: "Retour client", reception: "Réception", retour_fournisseur: "Retour fournisseur",
  ajustement: "Ajustement", casse: "Casse", inventaire: "Inventaire",
};

type Cible = { cible: "produit" | "emballage"; id: string; nom: string; stock: number };

function PageStock() {
  const acteur = useActeur();
  const admin = acteur.role === "admin";
  const produits = useProduits();
  const emballages = useEmballages().filter((e) => e.est_consigne);
  const [vue, setVue] = useState<"pleins" | "vides" | "mouvements" | "reception">("pleins");
  const [action, setAction] = useState<Cible | null>(null);

  return (
    <div className="pb-6">
      <LargeTitle title="Stock" subtitle="Pleins, vides et approvisionnement" />
      <div className="mx-4 mb-4 md:mx-0">
        <Segmented value={vue} onChange={setVue} options={[
          { value: "pleins", label: "Pleins" },
          { value: "vides", label: "Vides" },
          { value: "mouvements", label: "Mouvements" },
          ...(admin ? [{ value: "reception" as const, label: "Réception" }] : []),
        ]} />
      </div>

      {vue === "pleins" && (
        <Section title="Bouteilles / unités pleines" footer="Touchez un produit pour déclarer une casse ou faire l'inventaire.">
          {produits.filter((p) => p.actif).map((p) => {
            const C = CATEGORIES[p.categorie];
            const bas = p.stock <= p.seuil_alerte;
            return (
              <Row key={p.id} icon={bas ? <TriangleAlert size={16} /> : <C.icon size={16} />} iconBg={bas ? "var(--red)" : C.color}
                title={`${p.nom} ${p.format}`}
                subtitle={`${Math.floor(p.stock / p.par_cageot)} ${p.cageot_id ? "cageots" : "packs"} + ${p.stock % p.par_cageot} · alerte à ${p.seuil_alerte}`}
                value={<span className={cx("font-semibold", bas ? "text-red" : "text-label")}>{p.stock}</span>}
                chevron onClick={() => setAction({ cible: "produit", id: p.id, nom: `${p.nom} ${p.format}`, stock: p.stock })} />
            );
          })}
        </Section>
      )}

      {vue === "vides" && (
        <Section title="Emballages vides en magasin">
          {emballages.map((e) => {
            const bas = e.stock_vide <= e.seuil_alerte;
            return (
              <Row key={e.id} icon={bas ? <TriangleAlert size={16} /> : <Package size={16} />} iconBg={bas ? "var(--red)" : "var(--teal)"}
                title={e.nom} subtitle={`Alerte à ${e.seuil_alerte}`}
                value={<span className={cx("font-semibold", bas ? "text-red" : "text-label")}>{e.stock_vide}</span>}
                chevron onClick={() => setAction({ cible: "emballage", id: e.id, nom: e.nom, stock: e.stock_vide })} />
            );
          })}
        </Section>
      )}

      {vue === "mouvements" && <Mouvements />}
      {vue === "reception" && admin && <Reception />}

      <ActionStock c={action} onClose={() => setAction(null)} />
    </div>
  );
}

function Mouvements() {
  const mvts = useLiveQuery(() => db.mouvements.orderBy("date").reverse().limit(300).toArray(), []) ?? [];
  return (
    <Section title="Derniers mouvements" footer="Chaque mouvement est tracé avec la date et l'utilisateur.">
      {mvts.length === 0 && <Empty icon={<Package size={36} />} title="Aucun mouvement" />}
      {mvts.map((m) => (
        <Row key={m.id}
          icon={m.delta >= 0 ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}
          iconBg={m.delta >= 0 ? "var(--green)" : "var(--red)"}
          title={m.cible_nom}
          subtitle={`${LIB_MVT[m.type]}${m.document ? ` · ${m.document}` : ""} · ${dateHeure(m.date)} · ${m.user_nom}${m.note ? ` · ${m.note}` : ""}`}
          value={<span><b className={m.delta >= 0 ? "text-green" : "text-red"}>{m.delta > 0 ? "+" : ""}{m.delta}</b> <span className="text-[12px]">→ {m.stock_apres}</span></span>} />
      ))}
    </Section>
  );
}

function ActionStock({ c, onClose }: { c: Cible | null; onClose: () => void }) {
  const acteur = useActeur();
  const admin = acteur.role === "admin";
  const [type, setType] = useState<"casse" | "inventaire" | "ajustement">("casse");
  const [valeur, setValeur] = useState(0);
  const [note, setNote] = useState("");
  const [base, setBase] = useState<string | null>(null);
  if (c && c.id !== base) { setBase(c.id); setValeur(0); setType("casse"); setNote(""); }
  if (!c && base) setBase(null);
  const apres = !c ? 0 : type === "inventaire" ? valeur : type === "casse" ? c.stock - valeur : c.stock + valeur;
  return (
    <Sheet open={!!c} onClose={onClose} title={c?.nom ?? ""}
      footer={<Button full size="lg" color={type === "casse" ? "red" : "blue"} disabled={apres < 0} onClick={async () => {
        if (!c) return;
        try {
          await ajusterStock(acteur, { cible: c.cible, id: c.id, type, valeur, note });
          toast.ok("Mouvement enregistré");
          onClose();
        } catch (e) { toast.err(e instanceof Error ? e.message : "Erreur"); }
      }}>Enregistrer</Button>}>
      {c && (
        <>
          <div className="mx-4 mb-4">
            <Segmented value={type} onChange={(t) => { setType(t); setValeur(t === "inventaire" ? c.stock : 0); }} options={[
              { value: "casse", label: "Casse" },
              ...(admin ? [{ value: "inventaire" as const, label: "Inventaire" }, { value: "ajustement" as const, label: "Ajustement" }] : []),
            ]} />
          </div>
          <Section footer={type === "inventaire" ? `Stock théorique : ${c.stock}. Saisissez la quantité comptée.` : type === "casse" ? "Quantité cassée ou perdue (sortie de stock)." : "Correction positive ou négative."}>
            <div className="flex min-h-[64px] items-center justify-between px-4">
              <span>{type === "inventaire" ? "Compté" : type === "casse" ? "Cassés" : "Correction"}</span>
              <Stepper size="lg" value={valeur} min={type === "ajustement" ? -c.stock : 0} max={type === "casse" ? c.stock : undefined} onChange={setValeur} />
            </div>
            <Field label="Note" value={note} onChange={setNote} placeholder="Facultatif" />
          </Section>
          <p className="px-8 text-center text-[15px] text-label-2">
            Stock après : <b className={apres < 0 ? "text-red" : "text-label"}>{apres}</b>
          </p>
        </>
      )}
    </Sheet>
  );
}

function Reception() {
  const acteur = useActeur();
  const produits = useProduits().filter((p) => p.actif);
  const emballages = useEmballages().filter((e) => e.est_consigne);
  const cartes = useCartes();
  const fournisseurs = useLiveQuery(() => db.fournisseurs.toArray(), []) ?? [];
  const receptions = useLiveQuery(() => db.receptions.orderBy("date").reverse().limit(20).toArray(), []) ?? [];
  const [fid, setFid] = useState("");
  const [lignes, setLignes] = useState<Record<string, { cageots: number; unites: number }>>({});
  const [vides, setVides] = useState<Record<string, number>>({});
  const [nouveauF, setNouveauF] = useState("");
  const [doc, setDoc] = useState<DocRef | null>(null);
  const fournisseur = fid || fournisseurs[0]?.id || "";

  const saisies = Object.entries(lignes).map(([produit_id, l]) => ({ produit_id, ...l }));
  const r = calculerReception(saisies, cartes.produits, cartes.emballages, vides);

  return (
    <>
      <Section title="Fournisseur">
        <SelectField label="Fournisseur" value={fournisseur} onChange={setFid} options={fournisseurs.map((f) => ({ value: f.id, label: f.nom }))} />
        <div className="flex items-center gap-2 px-4 py-2">
          <input className="min-h-[40px] flex-1 rounded-[10px] bg-fill px-3 outline-none" placeholder="Ajouter un fournisseur" value={nouveauF} onChange={(e) => setNouveauF(e.target.value)} />
          <Button size="sm" variant="tinted" disabled={!nouveauF.trim()} onClick={async () => {
            const id = uid();
            await sauverReference(acteur, "fournisseurs", { id, nom: nouveauF.trim(), telephone: "", updated_at: maintenant() });
            setFid(id);
            setNouveauF("");
          }}>Ajouter</Button>
        </div>
      </Section>

      <Section title="Pleins reçus">
        {produits.map((p) => {
          const l = lignes[p.id] ?? { cageots: 0, unites: 0 };
          const set = (k: "cageots" | "unites", v: number) => setLignes((x) => ({ ...x, [p.id]: { ...l, [k]: v } }));
          return (
            <div key={p.id} className="border-b border-sep px-4 py-2.5 last:border-0">
              <p className="text-[15px] font-medium">{p.nom} <span className="text-label-2">{p.format}</span> <span className="text-[13px] text-label-2">· achat {ar(p.prix_achat)}/u.</span></p>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13px] text-label-2">{p.cageot_id ? "Cageots" : "Packs"} ({p.par_cageot})</span>
                <Stepper value={l.cageots} onChange={(v) => set("cageots", v)} />
                <span className="text-[13px] text-label-2">Unités</span>
                <Stepper value={l.unites} onChange={(v) => set("unites", v)} />
              </div>
            </div>
          );
        })}
      </Section>

      <Section title="Vides renvoyés au fournisseur" footer="Les vides renvoyés réduisent la consigne fournisseur à payer.">
        {emballages.map((e) => (
          <div key={e.id} className="flex min-h-[56px] items-center justify-between border-b border-sep px-4 last:border-0">
            <div><p className="text-[15px]">{e.nom}</p><p className="text-[12px] text-label-2">{e.stock_vide} en magasin</p></div>
            <Stepper value={vides[e.id] ?? 0} max={e.stock_vide} onChange={(v) => setVides((x) => ({ ...x, [e.id]: v }))} />
          </div>
        ))}
      </Section>

      <Section title="Récapitulatif">
        {r.emballages.map((l) => (
          <Row key={l.emballage_id} title={l.nom} subtitle={`${l.sortis} reçus − ${l.rendus} renvoyés`} value={ar(l.montant)} />
        ))}
        <Row title="Achat boissons" value={ar(r.total_achat)} />
        <Row title="Consigne fournisseur nette" value={ar(r.consigne_nette)} />
        <Row title={<b>Total à payer</b>} value={<b className="text-label">{ar(r.total)}</b>} />
      </Section>
      <div className="mx-4 mb-6 md:mx-0">
        <Button full size="lg" disabled={!fournisseur || (!r.lignes.length && !r.emballages.length)} onClick={async () => {
          try {
            const rec = await enregistrerReception(acteur, { fournisseur_id: fournisseur, saisies, videsRendus: vides });
            toast.ok(`Réception ${rec.numero} enregistrée`);
            setLignes({});
            setVides({});
          } catch (e) { toast.err(e instanceof Error ? e.message : "Erreur"); }
        }}><Truck size={18} /> Valider la réception</Button>
      </div>

      {receptions.length > 0 && (
        <Section title="Dernières réceptions">
          {receptions.map((rec) => (
            <Row key={rec.id} icon={<Truck size={15} />} iconBg="var(--purple)" title={rec.numero} subtitle={`${rec.fournisseur_nom} · ${dateHeure(rec.date)}`} value={ar(rec.total)} chevron onClick={() => setDoc({ type: "reception", doc: rec })} />
          ))}
        </Section>
      )}
      <DocumentSheet d={doc} onClose={() => setDoc(null)} />
    </>
  );
}
