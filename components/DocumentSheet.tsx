"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { useCartes, useEntreprise } from "@/lib/hooks";
import { ar } from "@/lib/money";
import { LIBELLE_MODE, pdfPaiement, pdfRetour, pdfVente, resumeVente } from "@/lib/pdf";
import type { Paiement, Reception, Retour, Vente } from "@/lib/types";
import { dateHeure, pl } from "@/lib/util";
import { DocActions } from "./DocActions";
import { Row, Section, Sheet } from "./ui";

export type DocRef =
  | { type: "vente"; doc: Vente }
  | { type: "retour"; doc: Retour }
  | { type: "paiement"; doc: Paiement }
  | { type: "reception"; doc: Reception };

export function DocumentSheet({ d, onClose }: { d: DocRef | null; onClose: () => void }) {
  const entreprise = useEntreprise();
  const { emballages } = useCartes();
  const clientId = d && d.type !== "reception" ? d.doc.client_id : null;
  const client = useLiveQuery(() => (clientId ? db.clients.get(clientId) : undefined), [clientId]);
  const ctx = { entreprise, client: client ?? null, emballages };

  return (
    <Sheet open={!!d} onClose={onClose} title={d?.doc.numero ?? ""} large>
      {d?.type === "vente" && (
        <>
          <Section title={`${d.doc.client_nom} · ${dateHeure(d.doc.date)}`}>
            {d.doc.lignes.map((l, i) => (
              <Row key={i} title={l.designation} subtitle={`${l.quantite} ${l.mode === "cageot" ? "cageot(s)" : "unité(s)"} × ${ar(l.prix_unitaire)}`} value={ar(l.total)} />
            ))}
          </Section>
          {d.doc.emballages.length > 0 && (
            <Section title="Emballages">
              {d.doc.emballages.map((l) => (
                <Row key={l.emballage_id} title={l.nom} subtitle={[l.sortis - l.achetes && `${l.sortis - l.achetes} consignés`, l.achetes && `${l.achetes} achetés`, l.rendus && `${l.rendus} rendus`].filter(Boolean).join(" · ")} value={ar(l.montant)} />
              ))}
            </Section>
          )}
          <Section>
            <Row title="Total liquide" value={ar(d.doc.total_liquide)} />
            {d.doc.remise > 0 && <Row title="Remise" value={ar(-d.doc.remise)} />}
            <Row title="Consigne nette" value={ar(d.doc.consigne + d.doc.emballages_achetes - d.doc.deconsigne)} />
            <Row title={<b>Net</b>} value={<b className="text-label">{ar(d.doc.net)}</b>} />
            <Row title={`Payé · ${LIBELLE_MODE[d.doc.mode_paiement]}`} value={ar(d.doc.paye)} />
            {d.doc.reste !== 0 && <Row title={d.doc.reste > 0 ? "Reste dû" : "Avoir"} value={ar(Math.abs(d.doc.reste))} />}
          </Section>
          <div className="px-4 pb-6">
            <DocActions generer={(f) => pdfVente(d.doc, ctx, f)} nomFichier={d.doc.numero} texte={resumeVente(d.doc, entreprise)} telephone={client?.telephone} />
          </div>
        </>
      )}
      {d?.type === "retour" && (
        <>
          <Section title={`${d.doc.client_nom} · ${dateHeure(d.doc.date)}`}>
            {d.doc.lignes.map((l) => (
              <Row key={l.emballage_id} title={l.nom} subtitle={[l.rendus && `${l.rendus} rendus`, l.achetes && `${l.achetes} cassés/achetés`].filter(Boolean).join(" · ")} value={ar(-l.montant)} />
            ))}
          </Section>
          <Section>
            <Row title="Consigne remboursée" value={ar(d.doc.total_rembourse)} />
            <Row title="Emballages achetés" value={ar(-d.doc.total_achat)} />
            <Row title={<b>{d.doc.net >= 0 ? "Remboursé" : "Payé par le client"}</b>} value={<b className="text-label">{ar(Math.abs(d.doc.net))}</b>} />
            <Row title="Règlement" value={d.doc.mode === "especes" ? "Espèces" : "Compte client"} />
          </Section>
          <div className="px-4 pb-6">
            <DocActions generer={(f) => pdfRetour(d.doc, ctx, f)} nomFichier={d.doc.numero} texte={`Reçu de retour ${d.doc.numero} : ${ar(d.doc.net, " ")}`} telephone={client?.telephone} />
          </div>
        </>
      )}
      {d?.type === "paiement" && (
        <>
          <Section title={`${d.doc.client_nom} · ${dateHeure(d.doc.date)}`}>
            <Row title="Montant" value={ar(d.doc.montant)} />
            <Row title="Mode" value={LIBELLE_MODE[d.doc.mode]} />
            {d.doc.note && <Row title="Note" value={d.doc.note} />}
            <Row title={d.doc.solde_apres >= 0 ? "Reste dû après" : "Avoir après"} value={ar(Math.abs(d.doc.solde_apres))} />
          </Section>
          <div className="px-4 pb-6">
            <DocActions ticketSeulement generer={() => pdfPaiement(d.doc, ctx)} nomFichier={d.doc.numero} texte={`Reçu ${d.doc.numero} : ${ar(d.doc.montant, " ")} reçus`} telephone={client?.telephone} />
          </div>
        </>
      )}
      {d?.type === "reception" && (
        <>
          <Section title={`${d.doc.fournisseur_nom} · ${dateHeure(d.doc.date)}`}>
            {d.doc.lignes.map((l, i) => (
              <Row key={i} title={l.designation} subtitle={`${pl(l.unites, "unité")} × ${ar(l.prix_achat)}`} value={ar(l.total)} />
            ))}
          </Section>
          {d.doc.emballages.length > 0 && (
            <Section title="Emballages fournisseur">
              {d.doc.emballages.map((l) => (
                <Row key={l.emballage_id} title={l.nom} subtitle={`${l.sortis} reçus · ${l.rendus} vides renvoyés`} value={ar(l.montant)} />
              ))}
            </Section>
          )}
          <Section>
            <Row title="Achat boissons" value={ar(d.doc.total_achat)} />
            <Row title="Consigne fournisseur nette" value={ar(d.doc.consigne_nette)} />
            <Row title={<b>Total</b>} value={<b className="text-label">{ar(d.doc.total)}</b>} />
          </Section>
        </>
      )}
    </Sheet>
  );
}
