"use client";

import { ChevronRight, CircleCheck, Package, Plus, RotateCcw, ShoppingCart, Trash2, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { CATEGORIES } from "@/components/categories";
import { ecran } from "@/components/Garde";
import { ClientPicker, soldeTexte } from "@/components/ClientPicker";
import { DocActions } from "@/components/DocActions";
import {
  Badge, Button, Empty, LargeTitle, MoneyField, Row, SearchBar, Section, Segmented, Sheet, Stepper, Toggle,
  confirmer, cx, toast,
} from "@/components/ui";
import { calculerPaiement, calculerVente, prixUnitaire, type ArticlePanier, type SaisieEmballage } from "@/lib/calc";
import { useCartes, useClients, useCompte, useEmballages, useEntreprise, useProduits } from "@/lib/hooks";
import { ar } from "@/lib/money";
import { enregistrerVente } from "@/lib/ops";
import { LIBELLE_MODE, libelleReste, pdfVente, resumeVente } from "@/lib/pdf";
import { useActeur } from "@/lib/session";
import { cible, pl } from "@/lib/util";
import type { Categorie, Client, ModePaiement, Produit, Vente } from "@/lib/types";

type Filtre = "tous" | Categorie;

export default ecran(PageVente);

function PageVente() {
  const acteur = useActeur();
  const produits = useProduits();
  const emballagesListe = useEmballages();
  const cartes = useCartes();
  const entreprise = useEntreprise();

  const clients = useClients();
  const [clientId, setClientId] = useState<string | null>(() => cible.prendre());
  const client = clients.find((c) => c.id === clientId) ?? null;
  const [pickClient, setPickClient] = useState(false);
  const [panier, setPanier] = useState<ArticlePanier[]>([]);
  const [saisies, setSaisies] = useState<Record<string, SaisieEmballage>>({});
  const [remise, setRemise] = useState(0);
  const [filtre, setFiltre] = useState<Filtre>("tous");
  const [q, setQ] = useState("");
  const [ajuster, setAjuster] = useState<string | null>(null);
  const [payer, setPayer] = useState(false);
  const [mode, setMode] = useState<ModePaiement>("especes");
  const [recu, setRecu] = useState<number | null>(null);
  const [surCompte, setSurCompte] = useState(false);
  const [busy, setBusy] = useState(false);
  const [terminee, setTerminee] = useState<Vente | null>(null);
  const [clientVente, setClientVente] = useState<Client | null>(null);

  const compte = useCompte(client?.id);
  const tarif = client?.tarif ?? "detail";
  const r = useMemo(
    () => calculerVente({ panier, produits: cartes.produits, emballages: cartes.emballages, tarif, remise, saisies, compte: client ? compte : null }),
    [panier, cartes, tarif, remise, saisies, compte, client],
  );
  // Par défaut : le client paie le net exact. S'il faut lui rendre de l'argent,
  // on le rembourse en espèces, sauf s'il a une dette : on la réduit d'abord.
  const recuDefaut = r.net >= 0 ? r.net : client && client.solde > 0 ? 0 : -r.net;
  const recuEffectif = mode === "credit" ? 0 : recu ?? recuDefaut;
  const detteClient = client && client.solde > 0 ? client.solde : 0;
  const surCompteActif = surCompte && detteClient > 0 && r.net >= 0 && mode !== "credit";
  const paiement = calculerPaiement(r.net, recuEffectif, !client, surCompteActif);

  const consignes = emballagesListe.filter((e) => e.est_consigne && e.actif);
  const categoriesPresentes = [...new Set(produits.filter((p) => p.actif).map((p) => p.categorie))];
  const catalogue = produits.filter(
    (p) => p.actif && (filtre === "tous" || p.categorie === filtre) && (!q || `${p.nom} ${p.format} ${p.marque}`.toLowerCase().includes(q.toLowerCase())),
  );

  const unitesUtilisees = (pid: string, sauf?: number) =>
    panier.reduce((t, a, i) => {
      if (a.produit_id !== pid || i === sauf) return t;
      const p = cartes.produits.get(pid);
      return t + (a.mode === "cageot" ? a.quantite * (p?.par_cageot ?? 1) : a.quantite);
    }, 0);

  function ajouter(p: Produit, m: "unite" | "cageot") {
    const facteur = m === "cageot" ? p.par_cageot : 1;
    if (unitesUtilisees(p.id) + facteur > p.stock) {
      toast.err(`Stock insuffisant : ${p.stock} ${p.nom} en stock`);
      return;
    }
    navigator.vibrate?.(8);
    setPanier((x) => {
      const i = x.findIndex((a) => a.produit_id === p.id && a.mode === m);
      if (i >= 0) return x.map((a, j) => (j === i ? { ...a, quantite: a.quantite + 1 } : a));
      return [...x, { produit_id: p.id, mode: m, quantite: 1 }];
    });
  }

  const setQte = (i: number, quantite: number) =>
    setPanier((x) => (quantite <= 0 ? x.filter((_, j) => j !== i) : x.map((a, j) => (j === i ? { ...a, quantite } : a))));

  const setSaisie = (id: string, s: Partial<SaisieEmballage>) =>
    setSaisies((x) => ({ ...x, [id]: { ...x[id], ...s } }));

  function reinitialiser() {
    setPanier([]);
    setSaisies({});
    setRemise(0);
    setRecu(null);
    setSurCompte(false);
    setMode("especes");
  }

  async function valider() {
    let autoriser = false;
    if (r.depassements.length) {
      const d = r.depassements.map((x) => `${x.nom} : détient ${x.detenu}, compte après ${x.apres}`).join("\n");
      autoriser = await confirmer("Plus de vides que dus", `${client ? client.nom : "Le client"} rapporte plus d'emballages qu'il n'en doit.\n${d}\nLa différence lui sera remboursée.`, "Confirmer");
      if (!autoriser) return;
    }
    setBusy(true);
    try {
      const v = await enregistrerVente(acteur, {
        client_id: client?.id ?? null, panier, saisies, remise, recu: recuEffectif, mode, autoriserNegatif: autoriser, surCompte: surCompteActif,
      });
      toast.ok(`Vente ${v.numero} enregistrée`);
      setClientVente(client);
      setTerminee(v);
      setPayer(false);
      reinitialiser();
    } catch (e) {
      toast.err(e instanceof Error ? e.message : "Erreur");
    } finally {
      setBusy(false);
    }
  }

  const solde = client ? soldeTexte(client.solde) : null;
  const vide = panier.length === 0 && r.emballages.length === 0;

  // ---------------------------------------------------------------- rendu
  return (
    <div className="pb-28 md:pb-0">
      <LargeTitle
        title="Vente"
        right={!vide && <Button variant="plain" size="sm" onClick={reinitialiser}><RotateCcw size={16} /> Vider</Button>}
      />

      <div className="lg:grid lg:grid-cols-[1fr_380px] lg:gap-6 xl:grid-cols-[1fr_440px]">
        {/* ---------- Colonne catalogue ---------- */}
        <div className="min-w-0">
          <Section title="1 · Client">
            <Row
              icon={<Users size={17} />}
              iconBg={client ? "var(--indigo)" : "#8e8e93"}
              title={client?.nom ?? "Client passager"}
              subtitle={client ? `Tarif ${tarif === "gros" ? "grossiste" : "détaillant"}` : "Touchez pour choisir un client"}
              value={solde && <span className="text-[13px]" style={{ color: solde.color }}>{solde.txt}</span>}
              chevron
              onClick={() => setPickClient(true)}
            />
            {client && consignes.some((e) => compte[e.id]) && (
              <div className="flex flex-wrap gap-1.5 px-4 pb-3">
                {consignes.filter((e) => compte[e.id]).map((e) => (
                  <Badge key={e.id} color="orange">{compte[e.id]} × {e.nom}</Badge>
                ))}
              </div>
            )}
          </Section>

          <div className="mx-4 mb-2 md:mx-0">
            <h2 className="px-4 pb-1.5 text-[13px] uppercase text-label-2">2 · Boissons</h2>
          </div>
          <SearchBar value={q} onChange={setQ} placeholder="Rechercher une boisson" />
          <div className="no-scrollbar mx-4 mb-3 flex gap-2 overflow-x-auto md:mx-0">
            {(["tous", ...categoriesPresentes] as Filtre[]).map((c) => (
              <button
                key={c}
                onClick={() => setFiltre(c)}
                className={cx(
                  "pressable min-h-[36px] shrink-0 rounded-full px-4 text-[15px] font-medium",
                  filtre === c ? "bg-blue text-white" : "bg-card text-label shadow-card",
                )}
              >
                {c === "tous" ? "Tout" : CATEGORIES[c].pluriel}
              </button>
            ))}
          </div>
          <div className="mx-4 mb-6 grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:mx-0 lg:grid-cols-2 xl:grid-cols-3">
            {catalogue.map((p) => {
              const C = CATEGORIES[p.categorie];
              const dansPanier = unitesUtilisees(p.id);
              const restant = p.stock - dansPanier;
              const emb = p.emballage_id ? cartes.emballages.get(p.emballage_id) : undefined;
              return (
                <div key={p.id} className={cx("flex flex-col rounded-xl bg-card p-3 shadow-card", restant <= 0 && "opacity-50")}>
                  <div className="flex items-start gap-2">
                    {p.photo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.photo} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover" />
                    ) : (
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white" style={{ background: C.color }}>
                        <C.icon size={19} />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-semibold leading-tight">{p.nom}</p>
                      <p className="truncate text-[12px] text-label-2">{p.format}{emb?.est_consigne ? " · consigné" : ""}</p>
                    </div>
                    {dansPanier > 0 && <span className="rounded-full bg-blue px-1.5 text-[12px] font-bold text-white tabular">{dansPanier}</span>}
                  </div>
                  <p className="mt-2 text-[15px] font-semibold tabular">{ar(prixUnitaire(p, tarif))}</p>
                  <p className={cx("text-[12px] tabular", p.stock <= p.seuil_alerte ? "text-orange" : "text-label-2")}>
                    Stock : {p.stock}
                  </p>
                  <div className="mt-2 flex gap-1.5">
                    <button onClick={() => ajouter(p, "unite")} disabled={restant <= 0} className="pressable flex min-h-[44px] flex-1 items-center justify-center gap-0.5 rounded-[10px] text-[13px] font-semibold text-blue disabled:opacity-40" style={{ background: "color-mix(in srgb, var(--blue) 13%, transparent)" }}>
                      <Plus size={14} strokeWidth={2.8} /> Unité
                    </button>
                    {p.par_cageot > 1 && (
                      <button onClick={() => ajouter(p, "cageot")} disabled={restant < p.par_cageot} className="pressable flex min-h-[44px] flex-1 items-center justify-center gap-0.5 rounded-[10px] text-[13px] font-semibold text-white disabled:opacity-40" style={{ background: "var(--blue)" }}>
                        <Plus size={14} strokeWidth={2.8} /> {p.cageot_id ? "Cageot" : "Pack"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* ---------- Colonne panier / récapitulatif ---------- */}
        <div className="min-w-0 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-48px)] lg:overflow-y-auto">
          <Section title="Panier">
            {panier.length === 0 ? (
              <Empty icon={<ShoppingCart size={40} />} title="Panier vide" text="Ajoutez des boissons à l'unité ou au cageot." />
            ) : (
              panier.map((a, i) => {
                const p = cartes.produits.get(a.produit_id);
                if (!p) return null;
                const facteur = a.mode === "cageot" ? p.par_cageot : 1;
                const max = Math.floor((p.stock - unitesUtilisees(p.id, i)) / facteur);
                const pu = a.mode === "cageot" ? p.prix_cageot : prixUnitaire(p, tarif);
                return (
                  <div key={`${a.produit_id}-${a.mode}`} className="border-b border-sep px-4 py-3 last:border-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{p.nom} <span className="font-normal text-label-2">{p.format}</span></p>
                        <p className="text-[13px] text-label-2 tabular">
                          {a.mode === "cageot" ? `${p.cageot_id ? "Cageot" : "Pack"} de ${p.par_cageot} · ` : ""}{ar(pu)}
                        </p>
                      </div>
                      <p className="font-semibold tabular">{ar(pu * a.quantite)}</p>
                    </div>
                    <div className="mt-2 flex items-center justify-between">
                      <button onClick={() => setQte(i, 0)} aria-label="Retirer" className="pressable flex h-11 w-11 items-center justify-center rounded-full text-red">
                        <Trash2 size={19} />
                      </button>
                      <Stepper value={a.quantite} onChange={(v) => setQte(i, v)} max={max} size="lg" />
                    </div>
                  </div>
                );
              })
            )}
          </Section>

          {/* Emballages consignés générés automatiquement */}
          {r.emballages.some((l) => l.sortis > 0) && (
            <Section title="3 · Emballages consignés" footer="Calcul automatique. Touchez une ligne pour corriger ou faire acheter l'emballage.">
              {r.emballages.filter((l) => l.sortis > 0 || saisies[l.emballage_id]?.sortis !== undefined).map((l) => (
                <Row
                  key={l.emballage_id}
                  icon={<Package size={16} />}
                  iconBg="var(--orange)"
                  title={l.nom}
                  subtitle={`${pl(l.sortis - l.achetes, "consigné")}${l.achetes ? ` · ${pl(l.achetes, "acheté")}` : ""} × ${ar(l.consigne_unitaire)}${l.sortis !== l.sortis_auto ? " · corrigé" : ""}`}
                  value={<span className="font-semibold text-label">{ar((l.sortis - l.achetes) * l.consigne_unitaire + l.achetes * l.prix_vente)}</span>}
                  chevron
                  onClick={() => setAjuster(l.emballage_id)}
                />
              ))}
            </Section>
          )}

          {/* Vides rapportés maintenant */}
          {(panier.length > 0 || client) && (
            <Section title="4 · Vides rapportés maintenant" footer="Les vides rendus en échange réduisent la consigne à payer.">
              {consignes.map((e) => {
                const rendus = saisies[e.id]?.rendus ?? 0;
                return (
                  <div key={e.id} className="flex min-h-[56px] items-center gap-3 border-b border-sep px-4 py-2 last:border-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px]">{e.nom}</p>
                      <p className="text-[12px] text-label-2 tabular">
                        {ar(e.consigne)}{client ? ` · détient ${compte[e.id] ?? 0}` : ""}
                        {rendus > 0 && <span className="text-green"> · −{ar(rendus * e.consigne)}</span>}
                      </p>
                    </div>
                    <Stepper value={rendus} onChange={(v) => setSaisie(e.id, { rendus: v })} />
                  </div>
                );
              })}
            </Section>
          )}

          {/* Récapitulatif */}
          {!vide && (
            <Section title="5 · Récapitulatif">
              <Recap label="Total liquide" value={ar(r.total_liquide)} />
              {acteur.role === "admin" && <MoneyField label="Remise" value={remise} onChange={setRemise} />}
              <Recap label="Consigne emballages (+)" value={ar(r.consigne)} />
              {r.emballages_achetes > 0 && <Recap label="Emballages achetés (+)" value={ar(r.emballages_achetes)} />}
              <Recap label="Vides rendus (−)" value={ar(-r.deconsigne)} color={r.deconsigne ? "var(--green)" : undefined} />
              <div className="flex items-center justify-between bg-fill px-4 py-3">
                <span className="text-[17px] font-semibold">{r.net >= 0 ? "Net à payer" : "À rembourser"}</span>
                <span className="text-[24px] font-bold tabular">{ar(Math.abs(r.net))}</span>
              </div>
            </Section>
          )}

          {!vide && (
            <div className="mx-4 mb-6 hidden md:mx-0 md:block">
              <Button full size="lg" color="green" onClick={() => { setRecu(null); setPayer(true); }}>
                Encaisser {ar(Math.abs(r.net))}
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Barre d'encaissement (téléphone) */}
      {!vide && (
        <div className="glass fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+50px)] z-30 flex items-center gap-3 border-t border-sep px-4 py-2.5 md:hidden">
          <div className="min-w-0 flex-1">
            <p className="text-[12px] text-label-2">{r.net >= 0 ? "Net à payer" : "À rembourser"}</p>
            <p className="text-[20px] font-bold leading-tight tabular">{ar(Math.abs(r.net))}</p>
          </div>
          <Button size="md" color="green" onClick={() => { setRecu(null); setPayer(true); }}>
            Encaisser <ChevronRight size={18} />
          </Button>
        </div>
      )}

      <ClientPicker open={pickClient} onClose={() => setPickClient(false)} onPick={(c) => { setClientId(c?.id ?? null); setSaisies({}); }} />

      {/* Ajustement d'un emballage */}
      <Sheet open={!!ajuster} onClose={() => setAjuster(null)} title={ajuster ? cartes.emballages.get(ajuster)?.nom ?? "" : ""}>
        {ajuster && (() => {
          const l = r.emballages.find((x) => x.emballage_id === ajuster);
          const e = cartes.emballages.get(ajuster)!;
          return (
            <>
              <Section title="Emballages remis au client" footer={`Calcul automatique : ${l?.sortis_auto ?? 0}.`}>
                <div className="flex min-h-[56px] items-center justify-between px-4">
                  <span>Sortis</span>
                  <Stepper size="lg" value={l?.sortis ?? 0} onChange={(v) => setSaisie(ajuster, { sortis: v })} />
                </div>
              </Section>
              <Section title="Achat définitif" footer={`Le client paie ${ar(e.prix_vente)} par emballage au lieu de la consigne (${ar(e.consigne)}). Ils ne seront pas suivis dans son compte ni remboursés.`}>
                <div className="flex min-h-[56px] items-center justify-between px-4">
                  <span>Achetés</span>
                  <Stepper size="lg" value={l?.achetes ?? 0} max={l?.sortis ?? 0} onChange={(v) => setSaisie(ajuster, { achetes: v })} />
                </div>
              </Section>
              <div className="px-4 pb-4">
                <Button full variant="gray" onClick={() => setSaisies((x) => ({ ...x, [ajuster]: { rendus: x[ajuster]?.rendus } }))}>
                  Revenir au calcul automatique
                </Button>
              </div>
            </>
          );
        })()}
      </Sheet>

      {/* Paiement */}
      <Sheet
        open={payer}
        onClose={() => setPayer(false)}
        title={r.net >= 0 ? `Encaisser ${ar(r.net)}` : `Rembourser ${ar(-r.net)}`}
        footer={
          <Button full size="lg" color="green" disabled={busy || !!paiement.erreur} onClick={() => void valider()}>
            {busy ? "Enregistrement…" : "Valider la vente"}
          </Button>
        }
      >
        <div className="mx-4 mb-4">
          <Segmented
            value={mode}
            onChange={(m) => { setMode(m); setRecu(null); }}
            options={(["especes", "mvola", "orange", "airtel", ...(client ? ["credit"] : [])] as ModePaiement[]).map((m) => ({
              value: m,
              label: m === "orange" ? "Orange" : m === "airtel" ? "Airtel" : m === "especes" ? "Espèces" : m === "credit" ? "Crédit" : "MVola",
            }))}
          />
        </div>
        {mode !== "credit" && (
          <Section
            title={r.net >= 0 ? `Montant reçu (${LIBELLE_MODE[mode]})` : "Montant remboursé"}
            footer={client && r.net > 0 ? "Paiement partiel possible : le reste est ajouté à la dette du client." : undefined}
          >
            {detteClient > 0 && r.net >= 0 && (
              <Toggle
                label="Déduire l'excédent de la dette"
                checked={surCompte}
                onChange={setSurCompte}
              />
            )}
            <MoneyField label="Montant" value={recuEffectif} onChange={setRecu} />
            <div className="flex flex-wrap gap-2 px-4 py-3">
              <Button size="sm" variant="tinted" onClick={() => setRecu(Math.abs(r.net))}>Exact</Button>
              {r.net > 0 && [...new Set([5000, 10000, 20000].map((pas) => Math.ceil(r.net / pas) * pas))]
                .filter((v) => v > r.net)
                .map((v) => <Button key={v} size="sm" variant="gray" onClick={() => setRecu(v)}>{ar(v)}</Button>)}
              {detteClient > 0 && r.net >= 0 && (
                <Button size="sm" variant="tinted" color="orange" onClick={() => { setSurCompte(true); setRecu(r.net + detteClient); }}>
                  Payer aussi la dette ({ar(detteClient)})
                </Button>
              )}
              {client && client.solde < 0 && r.net > 0 && (
                <Button size="sm" variant="tinted" color="green" onClick={() => setRecu(Math.max(0, r.net + client.solde))}>
                  Utiliser l&apos;avoir ({ar(-client.solde)})
                </Button>
              )}
            </div>
          </Section>
        )}
        <Section>
          <Recap label={r.net >= 0 ? "Net à payer" : "À rembourser"} value={ar(Math.abs(r.net))} bold />
          <Recap label={r.net >= 0 ? "Encaissé" : "Remboursé"} value={ar(Math.abs(paiement.paye))} />
          {paiement.monnaie > 0 && <Recap label="Monnaie à rendre" value={ar(paiement.monnaie)} color="var(--blue)" bold />}
          {paiement.reste !== 0 && (
            <Recap
              label={paiement.reste > 0 ? "Reste dû (crédit)" : detteClient > 0 ? "Déduit de la dette" : "Mis en avoir"}
              value={ar(Math.abs(paiement.reste))}
              color={paiement.reste > 0 ? "var(--red)" : "var(--green)"}
              bold
            />
          )}
          {client && <Recap label="Solde client après" value={soldeTexte(client.solde + paiement.reste).txt} />}
        </Section>
        {paiement.erreur && <p className="px-8 pb-4 text-center text-[15px] text-red">{paiement.erreur}</p>}
      </Sheet>

      {/* Vente terminée : facture */}
      <Sheet open={!!terminee} onClose={() => setTerminee(null)} title="Vente enregistrée">
        {terminee && (
          <div className="px-4 pb-6">
            <div className="mb-5 flex flex-col items-center text-center">
              <CircleCheck size={56} className="anim-pop mb-2 text-green" />
              <p className="text-[20px] font-bold">{terminee.numero}</p>
              <p className="text-label-2">{terminee.client_nom} · {ar(terminee.net)}</p>
              {terminee.reste > 0 && <Badge color="red">Reste dû {ar(terminee.reste)}</Badge>}
              {terminee.reste < 0 && <Badge color="green">{libelleReste(terminee)} : {ar(-terminee.reste)}</Badge>}
            </div>
            <DocActions
              generer={(f) => pdfVente(terminee, { entreprise, client: clientVente, emballages: cartes.emballages }, f)}
              nomFichier={terminee.numero}
              texte={resumeVente(terminee, entreprise)}
              telephone={clientVente?.telephone}
            />
            <Button full size="lg" className="mt-4" onClick={() => setTerminee(null)}>Nouvelle vente</Button>
          </div>
        )}
      </Sheet>
    </div>
  );
}

function Recap({ label, value, color, bold }: { label: string; value: string; color?: string; bold?: boolean }) {
  return (
    <div className="flex min-h-[44px] items-center justify-between border-b border-sep px-4 last:border-0">
      <span className={cx(bold && "font-semibold")}>{label}</span>
      <span className={cx("tabular", bold && "font-bold")} style={{ color }}>{value}</span>
    </div>
  );
}
