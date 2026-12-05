"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Camera, Plus, TriangleAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { CATEGORIES } from "@/components/categories";
import { ecran } from "@/components/Garde";
import {
  Badge, Button, Field, LargeTitle, MoneyField, Row, SearchBar, Section, SelectField, Sheet, Toggle, toast,
} from "@/components/ui";
import { db, maintenant, uid } from "@/lib/db";
import { useEmballages, useProduits } from "@/lib/hooks";
import { ar } from "@/lib/money";
import { sauverReference } from "@/lib/ops";
import { useActeur } from "@/lib/session";
import type { Categorie, Produit } from "@/lib/types";
import { imageEnDataUrl } from "@/lib/util";

export default ecran(PageProduits);

function PageProduits() {
  const acteur = useActeur();
  const admin = acteur.role === "admin";
  const produits = useProduits();
  const emballages = useEmballages();
  const [q, setQ] = useState("");
  const [edition, setEdition] = useState<Produit | null>(null);

  const groupes = useMemo(() => {
    const s = q.toLowerCase();
    const l = produits.filter((p) => (admin || p.actif) && (!s || `${p.nom} ${p.marque} ${p.format}`.toLowerCase().includes(s)));
    return (Object.keys(CATEGORIES) as Categorie[]).map((c) => ({ c, items: l.filter((p) => p.categorie === c) })).filter((g) => g.items.length);
  }, [produits, q, admin]);

  const nouveau = () => setEdition({
    id: uid(), nom: "", marque: "", format: "", categorie: "biere", prix_detail: 0, prix_gros: 0, prix_cageot: 0,
    prix_achat: 0, emballage_id: emballages.find((e) => e.kind === "bouteille")?.id ?? null,
    cageot_id: emballages.find((e) => e.kind === "cageot")?.id ?? null, par_cageot: 20, stock: 0, seuil_alerte: 0,
    photo: null, actif: true, updated_at: maintenant(),
  });

  return (
    <div className="pb-6">
      <LargeTitle title="Produits" right={admin && <Button size="sm" variant="tinted" onClick={nouveau}><Plus size={16} /> Nouveau</Button>} />
      <SearchBar value={q} onChange={setQ} placeholder="Nom, marque, format" />
      <div className="lg:grid lg:grid-cols-2 lg:gap-x-6">
        {groupes.map(({ c, items }) => {
          const C = CATEGORIES[c];
          return (
            <Section key={c} title={C.pluriel}>
              {items.map((p) => {
                const emb = emballages.find((e) => e.id === p.emballage_id);
                const marge = p.prix_gros - p.prix_achat;
                return (
                  <Row
                    key={p.id}
                    icon={p.photo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.photo} alt="" className="h-[29px] w-[29px] rounded-[7px] object-cover" />
                    ) : <C.icon size={16} />}
                    iconBg={p.photo ? "transparent" : C.color}
                    title={<span className={p.actif ? "" : "text-label-2 line-through"}>{p.nom} <span className="text-label-2">{p.format}</span></span>}
                    subtitle={`Détail ${ar(p.prix_detail)} · Gros ${ar(p.prix_gros)} · ${p.cageot_id ? "Cageot" : "Pack"} ${p.par_cageot} : ${ar(p.prix_cageot)}${admin ? ` · marge ${ar(marge)}/u.` : ""}${emb?.est_consigne ? " · consigné" : ""}`}
                    value={p.stock <= p.seuil_alerte ? <Badge color="red"><TriangleAlert size={11} className="mr-0.5" />{p.stock}</Badge> : <span className="tabular">{p.stock}</span>}
                    chevron={admin}
                    onClick={admin ? () => setEdition(p) : undefined}
                  />
                );
              })}
            </Section>
          );
        })}
      </div>
      <FormProduit p={edition} onClose={() => setEdition(null)} />
    </div>
  );
}

function FormProduit({ p, onClose }: { p: Produit | null; onClose: () => void }) {
  const acteur = useActeur();
  const emballages = useEmballages();
  const [x, setX] = useState<Produit | null>(null);
  const [base, setBase] = useState<string | null>(null);
  if (p && p.id !== base) { setBase(p.id); setX(p); }
  if (!p && base) { setBase(null); setX(null); }
  const existe = useLiveQuery(() => (p ? db.produits.get(p.id) : undefined), [p?.id]);
  const set = <K extends keyof Produit>(k: K, v: Produit[K]) => setX((y) => (y ? { ...y, [k]: v } : y));
  const num = (v: string) => parseInt(v.replace(/\D/g, "") || "0", 10);

  return (
    <Sheet open={!!p && !!x} onClose={onClose} title={existe ? "Modifier le produit" : "Nouveau produit"} large
      footer={<Button full size="lg" disabled={!x?.nom.trim() || !x?.par_cageot} onClick={async () => {
        if (!x) return;
        try {
          await sauverReference(acteur, "produits", x);
          toast.ok("Produit enregistré");
          onClose();
        } catch (e) { toast.err(e instanceof Error ? e.message : "Erreur"); }
      }}>Enregistrer</Button>}>
      {x && (
        <>
          <div className="mb-4 flex justify-center">
            <label className="pressable relative flex h-24 w-24 cursor-pointer items-center justify-center overflow-hidden rounded-[20px] bg-fill text-label-2">
              {x.photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={x.photo} alt="" className="h-full w-full object-cover" />
              ) : <Camera size={30} />}
              <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) set("photo", await imageEnDataUrl(f, 320));
              }} />
            </label>
          </div>
          <Section>
            <Field label="Nom" value={x.nom} onChange={(v) => set("nom", v)} placeholder="THB Pilsener" />
            <Field label="Marque" value={x.marque} onChange={(v) => set("marque", v)} placeholder="Brasseries STAR" />
            <Field label="Format" value={x.format} onChange={(v) => set("format", v)} placeholder="GM 65 cl" />
            <SelectField label="Catégorie" value={x.categorie} onChange={(v) => set("categorie", v)} options={(Object.keys(CATEGORIES) as Categorie[]).map((c) => ({ value: c, label: CATEGORIES[c].label }))} />
          </Section>
          <Section title="Prix du liquide">
            <MoneyField label="Unité détaillant" value={x.prix_detail} onChange={(v) => set("prix_detail", v)} />
            <MoneyField label="Unité grossiste" value={x.prix_gros} onChange={(v) => set("prix_gros", v)} />
            <MoneyField label={x.cageot_id ? "Cageot complet" : "Pack complet"} value={x.prix_cageot} onChange={(v) => set("prix_cageot", v)} />
            <MoneyField label="Prix d'achat (unité)" value={x.prix_achat} onChange={(v) => set("prix_achat", v)} />
          </Section>
          <Section title="Emballage" footer="Un emballage jetable (canette, PET, tetra) n'est jamais consigné : seul le liquide est facturé.">
            <SelectField label="Bouteille / contenant" value={x.emballage_id ?? ""} onChange={(v) => set("emballage_id", v || null)}
              options={[{ value: "", label: "Aucun" }, ...emballages.map((e) => ({ value: e.id, label: `${e.nom}${e.est_consigne ? "" : " (jetable)"}` }))]} />
            <SelectField label="Cageot" value={x.cageot_id ?? ""} onChange={(v) => set("cageot_id", v || null)}
              options={[{ value: "", label: "Aucun (pack jetable)" }, ...emballages.filter((e) => e.kind === "cageot").map((e) => ({ value: e.id, label: e.nom }))]} />
            <Field label="Unités par cageot / pack" value={x.par_cageot} inputMode="numeric" onChange={(v) => set("par_cageot", num(v))} />
          </Section>
          <Section title="Stock">
            {!existe && <Field label="Stock initial (unités)" value={x.stock} inputMode="numeric" onChange={(v) => set("stock", num(v))} />}
            <Field label="Alerte stock bas" value={x.seuil_alerte} inputMode="numeric" onChange={(v) => set("seuil_alerte", num(v))} />
            <Toggle label="Produit actif" checked={x.actif} onChange={(v) => set("actif", v)} />
          </Section>
          {existe && <p className="px-8 pb-4 text-center text-[13px] text-label-2">Pour corriger le stock, utilisez Stock → Inventaire (le mouvement est tracé).</p>}
        </>
      )}
    </Sheet>
  );
}
