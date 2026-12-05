// Test d'intégration : les opérations produites par l'application (IndexedDB)
// sont rejouées sur le vrai schéma PostgreSQL (PGlite) et doivent aboutir au même état.

import "fake-indexeddb/auto";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { db } from "./db";
import { chargerDemo } from "./seed";
import { enregistrerVente, sauverReference } from "./ops";

const ADMIN = "11111111-1111-4111-8111-111111111111";
const VENDEUR = "22222222-2222-4222-8222-222222222222";

async function base() {
  const pg = new PGlite();
  await pg.exec(`
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
  `);
  const sql = readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8").replace(/create extension[^;]*;/, "");
  await pg.exec(sql);
  await pg.exec(`insert into auth.users (id, email) values ('${ADMIN}', 'gerant@test.mg'), ('${VENDEUR}', 'vendeur@test.mg');`);
  return pg;
}
const comme = (pg: PGlite, uid: string) => pg.exec(`select set_config('app.uid', '${uid}', false)`);

describe("Schéma Supabase (PGlite) ⇄ base locale", () => {
  it("rejoue tout l'outbox de la démo et obtient exactement les mêmes stocks, comptes et soldes", async () => {
    const pg = await base();
    const roles = await pg.query<{ id: string; role: string }>("select id, role from utilisateurs order by role");
    expect(roles.rows.map((r) => r.role)).toEqual(["admin", "vendeur"]); // 1er compte = admin

    const acteur = { id: ADMIN, nom: "Gérant", role: "admin" as const };
    await chargerDemo(acteur);
    const outbox = await db.outbox.orderBy("seq").toArray();
    expect(outbox.length).toBeGreaterThan(40);

    await comme(pg, ADMIN);
    for (const e of outbox) {
      const r = await pg.query<{ r: { statut: string } }>("select appliquer_operation($1::jsonb) as r", [JSON.stringify(e.op)]);
      expect(r.rows[0].r.statut).toBe("appliquee");
    }
    // Idempotence : rejouer une opération ne change rien
    const again = await pg.query<{ r: { statut: string } }>("select appliquer_operation($1::jsonb) as r", [JSON.stringify(outbox[outbox.length - 5].op)]);
    expect(again.rows[0].r.statut).toBe("deja_appliquee");

    const local = {
      produits: Object.fromEntries((await db.produits.toArray()).map((p) => [p.id, p.stock])),
      vides: Object.fromEntries((await db.emballages.toArray()).map((e) => [e.id, e.stock_vide])),
      soldes: Object.fromEntries((await db.clients.toArray()).map((c) => [c.id, c.solde])),
      comptes: Object.fromEntries((await db.comptes.toArray()).map((c) => [`${c.client_id}/${c.emballage_id}`, c.quantite])),
      ventes: await db.ventes.count(),
      mouvements: await db.mouvements.count(),
    };
    const serveur = {
      produits: Object.fromEntries((await pg.query<{ id: string; stock: number }>("select id, stock from produits")).rows.map((r) => [r.id, r.stock])),
      vides: Object.fromEntries((await pg.query<{ id: string; stock_vide: number }>("select id, stock_vide from emballages")).rows.map((r) => [r.id, r.stock_vide])),
      soldes: Object.fromEntries((await pg.query<{ id: string; solde: number }>("select id, solde from clients")).rows.map((r) => [r.id, r.solde])),
      comptes: Object.fromEntries((await pg.query<{ k: string; quantite: number }>("select client_id || '/' || emballage_id as k, quantite from comptes_emballage")).rows.map((r) => [r.k, r.quantite])),
      ventes: (await pg.query<{ n: number }>("select count(*)::int as n from ventes")).rows[0].n,
      mouvements: (await pg.query<{ n: number }>("select count(*)::int as n from mouvements")).rows[0].n,
    };
    expect(serveur).toEqual(local);
    console.log(`${outbox.length} opérations rejouées ; ${local.ventes} ventes ; ${local.mouvements} mouvements`);

    // Vue de rapport
    const top = await pg.query("select designation, sum(unites)::int as u from v_vente_lignes group by 1 order by 2 desc limit 1");
    expect(top.rows.length).toBe(1);

    // Règle : compte emballage négatif refusé sans confirmation, et rien n'est écrit (transaction)
    await db.outbox.clear();
    const client = (await db.clients.toArray())[3];
    const gm = (await db.emballages.toArray()).find((e) => e.nom.includes("GM"))!;
    const thb = (await db.produits.toArray()).find((p) => p.emballage_id === gm.id)!;
    await enregistrerVente(acteur, {
      client_id: client.id, panier: [{ produit_id: thb.id, mode: "unite", quantite: 1 }],
      saisies: { [gm.id]: { rendus: 9999 } }, remise: 0, recu: 0, mode: "especes", autoriserNegatif: true,
    });
    const op = (await db.outbox.toArray())[0].op;
    const stockAvant = (await pg.query<{ stock: number }>("select stock from produits where id = $1", [thb.id])).rows[0].stock;
    await expect(pg.query("select appliquer_operation($1::jsonb)", [JSON.stringify({ ...op, autoriser_negatif: false })])).rejects.toThrow(/négatif/);
    const stockApres = (await pg.query<{ stock: number }>("select stock from produits where id = $1", [thb.id])).rows[0].stock;
    expect(stockApres).toBe(stockAvant);
    // Avec confirmation : accepté
    const ok = await pg.query<{ r: { statut: string } }>("select appliquer_operation($1::jsonb) as r", [JSON.stringify(op)]);
    expect(ok.rows[0].r.statut).toBe("appliquee");

    // Le vendeur ne peut pas modifier les prix
    await comme(pg, VENDEUR);
    await db.outbox.clear();
    await sauverReference(acteur, "produits", { ...thb, prix_gros: 1 });
    const opPrix = (await db.outbox.toArray())[0].op;
    await expect(pg.query("select appliquer_operation($1::jsonb)", [JSON.stringify({ ...opPrix, id: crypto.randomUUID() })])).rejects.toThrow(/administrateur/);

    // Jetable refusé dans les comptes emballages
    const jet = (await db.emballages.toArray()).find((e) => !e.est_consigne)!;
    await comme(pg, ADMIN);
    await expect(pg.query(`insert into comptes_emballage (client_id, emballage_id, quantite) values ($1, $2, 1)`, [client.id, jet.id])).rejects.toThrow(/jetable/);

    // Synchronisation descendante
    const ch = await pg.query<{ c: Record<string, unknown[]> }>("select changements_depuis('1970-01-01') as c");
    expect(ch.rows[0].c.produits.length).toBe(10);
  }, 60_000);
});
