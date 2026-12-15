"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Banknote, Package, ShoppingCart, Smartphone, Store, TriangleAlert, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ecran } from "@/components/Garde";
import { Button, Empty, LargeTitle, Row, Section, Segmented } from "@/components/ui";
import { db } from "@/lib/db";
import { useCartes, useClients, useEmballages, useProduits, useTousComptes } from "@/lib/hooks";
import { ar, nombre } from "@/lib/money";
import { useActeur } from "@/lib/session";
import { LIBELLE_MODE } from "@/lib/pdf";
import { MODES_CAISSE, caisse, debutJour, debutMois, debutSemaine, parJour, stats, topClients, topProduits } from "@/lib/stats";
import { cible } from "@/lib/util";

export default ecran(Accueil);

type Periode = "jour" | "semaine" | "mois";

function Accueil() {
  const acteur = useActeur();
  const admin = acteur.role === "admin";
  const router = useRouter();
  const [periode, setPeriode] = useState<Periode>("jour");
  const depuisMois = useMemo(() => {
    const d = debutMois();
    d.setDate(d.getDate() - 14);
    return d.toISOString();
  }, []);
  const ventes = useLiveQuery(() => db.ventes.where("date").aboveOrEqual(depuisMois).toArray(), [depuisMois]) ?? [];
  const paiements = useLiveQuery(() => db.paiements.where("date").aboveOrEqual(depuisMois).toArray(), [depuisMois]) ?? [];
  const retours = useLiveQuery(() => db.retours.where("date").aboveOrEqual(depuisMois).toArray(), [depuisMois]) ?? [];
  const clients = useClients();
  const comptes = useTousComptes();
  const produits = useProduits();
  const emballages = useEmballages();
  const { emballages: mapEmb } = useCartes();

  const debut = periode === "jour" ? debutJour() : periode === "semaine" ? debutSemaine() : debutMois();
  const s = stats(ventes, debut);
  const c = caisse(ventes, paiements, retours, debut);
  const jours = parJour(ventes, 14);
  const max = Math.max(1, ...jours.map((j) => j.liquide + Math.max(0, j.consigne)));

  const valeurParClient = new Map<string, number>();
  let valeurTotale = 0;
  for (const c of comptes) {
    const e = mapEmb.get(c.emballage_id);
    if (!e?.est_consigne) continue;
    valeurParClient.set(c.client_id, (valeurParClient.get(c.client_id) ?? 0) + c.quantite * e.consigne);
    valeurTotale += c.quantite * e.consigne;
  }
  const dettesArgent = clients.filter((c) => c.solde > 0).sort((a, b) => b.solde - a.solde).slice(0, 5);
  const dettesEmb = clients.filter((c) => (valeurParClient.get(c.id) ?? 0) > 0).sort((a, b) => (valeurParClient.get(b.id) ?? 0) - (valeurParClient.get(a.id) ?? 0)).slice(0, 5);
  const totalDettes = clients.reduce((t, c) => t + Math.max(0, c.solde), 0);
  const alertesPleins = produits.filter((p) => p.actif && p.stock <= p.seuil_alerte);
  const alertesVides = emballages.filter((e) => e.est_consigne && e.stock_vide <= e.seuil_alerte);
  const tp = topProduits(ventes, debut);
  const tc = topClients(ventes, debut);

  const ouvrirClient = (id: string, href: string) => { cible.poser(id); router.push(href); };
  const libelle = { jour: "aujourd'hui", semaine: "cette semaine", mois: "ce mois-ci" }[periode];

  return (
    <div className="pb-6">
      <LargeTitle
        title="Accueil"
        subtitle={new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}
        right={<Button size="sm" color="green" onClick={() => router.push("/vente")}><ShoppingCart size={16} /> Vendre</Button>}
      />
      <div className="mx-4 mb-4 md:mx-0 md:max-w-md">
        <Segmented value={periode} onChange={setPeriode} options={[
          { value: "jour", label: "Jour" }, { value: "semaine", label: "Semaine" }, { value: "mois", label: "Mois" },
        ]} />
      </div>

      <div className="mx-4 mb-6 grid grid-cols-2 gap-2.5 md:mx-0 lg:grid-cols-4">
        <Tuile label={`Liquide vendu ${libelle}`} valeur={ar(s.liquide)} detail={`${s.nb} vente${s.nb > 1 ? "s" : ""}`} couleur="var(--green)" grand />
        <Tuile label="Consigne nette" valeur={ar(s.consigne)} detail="emballages sortis − rendus" couleur="var(--orange)" />
        <Tuile label="Caisse (net)" valeur={ar(c.total)} detail={s.credit ? `crédit accordé ${ar(s.credit)}` : "aucun crédit accordé"} />
        {admin ? <Tuile label="Marge brute" valeur={ar(s.marge)} detail={s.liquide ? `${Math.round((s.marge / s.liquide) * 100)} % du liquide` : "—"} couleur="var(--blue)" />
          : <Tuile label="Emballages chez clients" valeur={ar(valeurTotale)} couleur="var(--orange)" />}
      </div>

      <div className="lg:grid lg:grid-cols-2 lg:gap-x-6">
        <Section title="14 derniers jours" footer="Vert : liquide · orange : consigne nette">
          <div className="px-4 pt-4 pb-3">
            <div className="flex h-36 items-end gap-1">
              {jours.map((j) => {
                const auj = j.date.getTime() === debutJour().getTime();
                return (
                  <div key={j.date.toISOString()} className="group relative flex h-full flex-1 flex-col justify-end" title={`${j.date.toLocaleDateString("fr-FR")} : ${ar(j.liquide)} + consigne ${ar(j.consigne)}`}>
                    <div className="rounded-t-[3px] bg-orange" style={{ height: `${(Math.max(0, j.consigne) / max) * 100}%`, opacity: auj ? 1 : 0.75 }} />
                    <div className="rounded-b-[3px] bg-green" style={{ height: `${(j.liquide / max) * 100}%`, opacity: auj ? 1 : 0.75, minHeight: j.liquide ? 2 : 0 }} />
                  </div>
                );
              })}
            </div>
            <div className="mt-1 flex gap-1 text-center text-[10px] text-label-2">
              {jours.map((j, i) => <span key={i} className="flex-1">{i % 2 === 1 ? j.date.getDate() : ""}</span>)}
            </div>
          </div>
        </Section>

        <Section
          title={`Caisse ${libelle}`}
          footer="Ventes encaissées + dettes payées − remboursements (consigne, avoirs). À comparer avec l'argent compté et les relevés MVola, Orange Money et Airtel Money."
        >
          {MODES_CAISSE.map((m) => {
            const l = c.lignes[m];
            return (
              <Row
                key={m}
                icon={m === "especes" ? <Banknote size={16} /> : <Smartphone size={16} />}
                iconBg={m === "especes" ? "var(--green)" : m === "mvola" ? "#f5a623" : m === "orange" ? "#ff7900" : "#e4002b"}
                title={LIBELLE_MODE[m]}
                value={<b className="text-label">{ar(l.solde)}</b>}
              >
                <p className="text-[13px] leading-snug text-label-2 tabular">
                  Ventes {ar(l.ventes)} · dettes {ar(l.dettes)}
                  {l.sorties > 0 && <span className="block">Rendu aux clients {ar(-l.sorties)}</span>}
                </p>
              </Row>
            );
          })}
          <Row title={<b>Total</b>} value={<b className="text-label">{ar(c.total)}</b>} />
        </Section>

        <Section title="Emballages et créances">
          <Row icon={<Package size={16} />} iconBg="var(--orange)" title="Emballages chez les clients" value={<b className="text-label">{ar(valeurTotale)}</b>} chevron onClick={() => router.push("/emballages")} />
          <Row icon={<Store size={16} />} iconBg="var(--red)" title="Dettes clients (argent)" value={<b className="text-label">{ar(totalDettes)}</b>} chevron onClick={() => router.push("/clients")} />
          {emballages.filter((e) => e.est_consigne).map((e) => (
            <Row key={e.id} title={e.nom} subtitle={`${nombre(comptes.filter((c) => c.emballage_id === e.id).reduce((t, c) => t + c.quantite, 0))} chez les clients · ${e.stock_vide} vides en magasin`} />
          ))}
        </Section>

        <Section title={`Top produits ${libelle}`}>
          {tp.length === 0 && <Empty icon={<ShoppingCart size={32} />} title="Pas encore de vente" />}
          {tp.map((p, i) => (
            <Row key={p.nom} title={<span><span className="mr-2 text-label-2 tabular">{i + 1}</span>{p.nom}</span>} subtitle={`${nombre(p.unites)} unités`} value={ar(p.montant)} />
          ))}
        </Section>

        <Section title={`Top clients ${libelle}`}>
          {tc.length === 0 && <Empty icon={<Store size={32} />} title="Pas encore de vente client" />}
          {tc.map((c, i) => (
            <Row key={c.nom} title={<span><span className="mr-2 text-label-2 tabular">{i + 1}</span>{c.nom}</span>} subtitle={`${c.nb} achat${c.nb > 1 ? "s" : ""}`} value={ar(c.montant)} />
          ))}
        </Section>

        <Section title="Doivent le plus d'argent">
          {dettesArgent.length === 0 && <Empty icon={<Store size={32} />} title="Aucune dette" />}
          {dettesArgent.map((c) => (
            <Row key={c.id} title={c.nom} value={<span className="font-semibold text-red">{ar(c.solde)}</span>} chevron onClick={() => router.push("/clients")} />
          ))}
        </Section>

        <Section title="Doivent le plus d'emballages">
          {dettesEmb.map((c) => (
            <Row key={c.id} title={c.nom} value={<span className="font-semibold text-orange">{ar(valeurParClient.get(c.id) ?? 0)}</span>} chevron onClick={() => ouvrirClient(c.id, "/retour")} />
          ))}
        </Section>

        <Section title="Alertes de stock" className="lg:col-span-2">
          {alertesPleins.length + alertesVides.length === 0 && <Row title="Aucune alerte" subtitle="Tous les stocks sont au-dessus des seuils." />}
          {alertesPleins.map((p) => (
            <Row key={p.id} icon={<TriangleAlert size={16} />} iconBg="var(--red)" title={`${p.nom} ${p.format}`} subtitle={`Pleins · seuil ${p.seuil_alerte}`} value={<b className="text-red">{p.stock}</b>} chevron onClick={() => router.push("/stock")} />
          ))}
          {alertesVides.map((e) => (
            <Row key={e.id} icon={<TriangleAlert size={16} />} iconBg="var(--orange)" title={e.nom} subtitle={`Vides · seuil ${e.seuil_alerte}`} value={<b className="text-orange">{e.stock_vide}</b>} chevron onClick={() => router.push("/stock")} />
          ))}
        </Section>
      </div>

      <div className="mx-4 grid grid-cols-2 gap-2.5 md:hidden">
        <Button size="lg" color="green" onClick={() => router.push("/vente")}><ShoppingCart size={18} /> Vente</Button>
        <Button size="lg" color="orange" onClick={() => router.push("/retour")}><Undo2 size={18} /> Retour</Button>
      </div>
    </div>
  );
}

function Tuile({ label, valeur, detail, couleur, grand }: { label: string; valeur: string; detail?: string; couleur?: string; grand?: boolean }) {
  return (
    <div className="rounded-xl bg-card p-3.5 shadow-card">
      <p className="text-[13px] leading-tight text-label-2">{label}</p>
      <p className={`mt-1 font-bold tabular ${grand ? "text-[24px]" : "text-[20px]"}`} style={{ color: couleur }}>{valeur}</p>
      {detail && <p className="mt-0.5 text-[12px] text-label-2">{detail}</p>}
    </div>
  );
}
