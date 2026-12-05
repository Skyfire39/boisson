"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ArrowDownLeft, FileText, ShoppingCart, Truck, Undo2 } from "lucide-react";
import { useState } from "react";
import { DocumentSheet, type DocRef } from "@/components/DocumentSheet";
import { ecran } from "@/components/Garde";
import { Badge, Empty, LargeTitle, Row, SearchBar, Section, Segmented } from "@/components/ui";
import { db } from "@/lib/db";
import { ar } from "@/lib/money";
import { LIBELLE_MODE } from "@/lib/pdf";
import { dateHeure } from "@/lib/util";

export default ecran(PageDocuments);

type Vue = "vente" | "retour" | "paiement" | "reception";

function PageDocuments() {
  const [vue, setVue] = useState<Vue>("vente");
  const [q, setQ] = useState("");
  const [doc, setDoc] = useState<DocRef | null>(null);
  const docs = useLiveQuery(async () => {
    const table = { vente: db.ventes, retour: db.retours, paiement: db.paiements, reception: db.receptions }[vue];
    const rows = await table.orderBy("date").reverse().limit(500).toArray();
    return rows.map((doc) => ({ type: vue, doc }) as DocRef);
  }, [vue]) ?? [];
  const s = q.toLowerCase();
  const liste = docs.filter((d) => !s || `${d.doc.numero} ${"client_nom" in d.doc ? d.doc.client_nom : d.doc.fournisseur_nom}`.toLowerCase().includes(s));

  return (
    <div className="pb-6">
      <LargeTitle title="Documents" subtitle="Factures, reçus et réceptions" />
      <div className="mx-4 mb-3 md:mx-0">
        <Segmented value={vue} onChange={setVue} options={[
          { value: "vente", label: "Factures" },
          { value: "retour", label: "Retours" },
          { value: "paiement", label: "Paiements" },
          { value: "reception", label: "Réceptions" },
        ]} />
      </div>
      <SearchBar value={q} onChange={setQ} placeholder="Numéro ou client" />
      <Section>
        {liste.length === 0 && <Empty icon={<FileText size={40} />} title="Aucun document" />}
        {liste.map((d) => (
          <Row
            key={d.doc.id}
            icon={d.type === "vente" ? <ShoppingCart size={15} /> : d.type === "retour" ? <Undo2 size={15} /> : d.type === "paiement" ? <ArrowDownLeft size={15} /> : <Truck size={15} />}
            iconBg={d.type === "vente" ? "var(--green)" : d.type === "retour" ? "var(--orange)" : d.type === "paiement" ? "var(--blue)" : "var(--purple)"}
            title={<span>{d.doc.numero} {d.type === "vente" && d.doc.reste > 0 && <Badge color="red">crédit</Badge>}</span>}
            subtitle={`${"client_nom" in d.doc ? d.doc.client_nom : d.doc.fournisseur_nom} · ${dateHeure(d.doc.date)}${d.type === "vente" ? ` · ${LIBELLE_MODE[d.doc.mode_paiement]}` : ""}`}
            value={ar(d.type === "vente" ? d.doc.net : d.type === "retour" ? d.doc.net : d.type === "paiement" ? d.doc.montant : d.doc.total)}
            chevron
            onClick={() => setDoc(d)}
          />
        ))}
      </Section>
      <DocumentSheet d={doc} onClose={() => setDoc(null)} />
    </div>
  );
}
