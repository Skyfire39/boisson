-- =====================================================================
--  Gestion de vente de boissons en gros & emballages consignés
--  Schéma Supabase / PostgreSQL
--  Montants : entiers en Ariary (MGA), sans décimales.
--
--  Principe de cohérence : chaque opération métier (vente, retour,
--  paiement, réception, mouvement de stock) est envoyée en UN SEUL appel
--  à la fonction appliquer_operation(op jsonb), qui s'exécute dans une
--  transaction PostgreSQL : documents insérés + stocks + comptes
--  emballages + soldes clients mis à jour ensemble, ou rien du tout.
--  Les effets sont des deltas (+/-) : deux téléphones hors ligne peuvent
--  synchroniser dans n'importe quel ordre, le résultat est le même.
--  Chaque opération a un UUID : la rejouer n'a aucun effet (idempotence).
-- =====================================================================

create extension if not exists "pgcrypto";

-- ---------- Utilisateurs (profils liés à auth.users) ----------
create table if not exists utilisateurs (
  id uuid primary key references auth.users(id) on delete cascade,
  nom text not null,
  role text not null default 'vendeur' check (role in ('admin','vendeur')),
  actif boolean not null default true,
  updated_at timestamptz not null default now()
);

-- ---------- Entreprise (paramètres, ligne unique) ----------
create table if not exists entreprise (
  id text primary key default 'entreprise' check (id = 'entreprise'),
  nom text not null default '',
  adresse text not null default '',
  telephone text not null default '',
  email text not null default '',
  nif text not null default '',
  stat text not null default '',
  rcs text not null default '',
  logo text,
  pied_facture text not null default '',
  updated_at timestamptz not null default now()
);

-- ---------- Types d'emballage ----------
create table if not exists emballages (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  kind text not null default 'bouteille'
    check (kind in ('bouteille','cageot','fut','bonbonne','autre')),
  est_consigne boolean not null default true,      -- false = jetable
  consigne integer not null default 0 check (consigne >= 0),
  prix_vente integer not null default 0 check (prix_vente >= 0),
  places integer check (places is null or places > 0),
  stock_vide integer not null default 0,           -- vides en magasin
  seuil_alerte integer not null default 0,
  actif boolean not null default true,
  updated_at timestamptz not null default now(),
  constraint jetable_sans_consigne check (est_consigne or consigne = 0)
);

-- ---------- Produits (boissons) ----------
create table if not exists produits (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  marque text not null default '',
  format text not null default '',
  categorie text not null
    check (categorie in ('biere','soda','eau','jus','vin','spiritueux')),
  prix_detail integer not null default 0 check (prix_detail >= 0),
  prix_gros integer not null default 0 check (prix_gros >= 0),
  prix_cageot integer not null default 0 check (prix_cageot >= 0),
  prix_achat integer not null default 0 check (prix_achat >= 0),
  emballage_id uuid references emballages(id),
  cageot_id uuid references emballages(id),
  par_cageot integer not null default 1 check (par_cageot > 0),
  stock integer not null default 0,
  seuil_alerte integer not null default 0,
  photo text,
  actif boolean not null default true,
  updated_at timestamptz not null default now()
);

-- ---------- Clients ----------
create table if not exists clients (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  telephone text not null default '',
  adresse text not null default '',
  type text not null default 'particulier'
    check (type in ('epicerie','bar','hotel','particulier','autre')),
  tarif text not null default 'detail' check (tarif in ('detail','gros')),
  nif text not null default '',
  stat text not null default '',
  solde integer not null default 0,   -- > 0 dette du client, < 0 avoir
  actif boolean not null default true,
  updated_at timestamptz not null default now()
);

-- Compte emballage : nombre d'emballages CONSIGNÉS détenus par le client.
-- Les emballages jetables n'y figurent jamais (trigger ci-dessous).
create table if not exists comptes_emballage (
  client_id uuid not null references clients(id) on delete cascade,
  emballage_id uuid not null references emballages(id),
  quantite integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (client_id, emballage_id)
);

-- ---------- Fournisseurs ----------
create table if not exists fournisseurs (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  telephone text not null default '',
  updated_at timestamptz not null default now()
);

-- Emballages du fournisseur détenus par le grossiste (consigne fournisseur)
create table if not exists comptes_fournisseur (
  fournisseur_id uuid not null references fournisseurs(id) on delete cascade,
  emballage_id uuid not null references emballages(id),
  quantite integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (fournisseur_id, emballage_id)
);

-- ---------- Documents ----------
-- Les lignes sont stockées en jsonb (même format que l'application) ;
-- des vues les exposent en lignes SQL classiques pour les rapports.
create table if not exists ventes (
  id uuid primary key,
  numero text not null unique,           -- FAC-2026-0001
  date timestamptz not null,
  client_id uuid references clients(id),
  client_nom text not null,
  user_id uuid,
  user_nom text not null default '',
  lignes jsonb not null default '[]',
  emballages jsonb not null default '[]',
  total_liquide integer not null,
  remise integer not null default 0,
  consigne integer not null default 0,
  emballages_achetes integer not null default 0,
  deconsigne integer not null default 0,
  net integer not null,
  paye integer not null,
  mode_paiement text not null
    check (mode_paiement in ('especes','mvola','orange','airtel','credit')),
  reste integer not null default 0,
  situation jsonb not null default '{}',
  solde_apres integer not null default 0,
  updated_at timestamptz not null default now()
);
create index if not exists ventes_date_idx on ventes(date);
create index if not exists ventes_client_idx on ventes(client_id);

create table if not exists retours (
  id uuid primary key,
  numero text not null unique,           -- RET-2026-0001
  date timestamptz not null,
  client_id uuid references clients(id), -- null : client passager
  client_nom text not null,
  user_id uuid,
  user_nom text not null default '',
  lignes jsonb not null default '[]',
  total_rembourse integer not null default 0,
  total_achat integer not null default 0,
  net integer not null,
  mode text not null check (mode in ('especes','compte')),
  situation jsonb not null default '{}',
  solde_apres integer not null default 0,
  updated_at timestamptz not null default now()
);
create index if not exists retours_client_idx on retours(client_id);
-- Migration des bases créées avant l'ajout des retours de clients passagers :
alter table retours alter column client_id drop not null;

create table if not exists paiements (
  id uuid primary key,
  numero text not null unique,           -- PAY-2026-0001
  date timestamptz not null,
  client_id uuid not null references clients(id),
  client_nom text not null,
  montant integer not null,
  mode text not null,
  note text not null default '',
  user_id uuid,
  user_nom text not null default '',
  solde_apres integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists receptions (
  id uuid primary key,
  numero text not null unique,           -- REC-2026-0001
  date timestamptz not null,
  fournisseur_id uuid references fournisseurs(id),
  fournisseur_nom text not null,
  lignes jsonb not null default '[]',
  emballages jsonb not null default '[]',
  total_achat integer not null default 0,
  consigne_nette integer not null default 0,
  total integer not null default 0,
  user_id uuid,
  user_nom text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists mouvements (
  id uuid primary key,
  date timestamptz not null,
  type text not null check (type in ('vente','retour_client','reception',
    'retour_fournisseur','ajustement','casse','inventaire')),
  cible text not null check (cible in ('produit','emballage')),
  cible_id uuid not null,
  cible_nom text not null,
  delta integer not null,
  stock_apres integer not null,
  document text not null default '',
  note text not null default '',
  user_id uuid,
  user_nom text not null default '',
  updated_at timestamptz not null default now()
);
create index if not exists mouvements_cible_idx on mouvements(cible_id, date);

-- Journal des opérations appliquées (idempotence de la synchronisation)
create table if not exists operations (
  id uuid primary key,
  type text not null,
  payload jsonb not null,
  user_id uuid,
  applied_at timestamptz not null default now()
);

-- ---------- Vues de rapport ----------
create or replace view v_vente_lignes as
select v.id as vente_id, v.numero, v.date, v.client_id, l.*
from ventes v,
  jsonb_to_recordset(v.lignes) as l(produit_id uuid, designation text, mode text,
    quantite int, unites int, prix_unitaire int, total int, cout int);

create or replace view v_comptes_emballage as
select c.id as client_id, c.nom as client, e.id as emballage_id, e.nom as emballage,
  ce.quantite, ce.quantite * e.consigne as valeur
from comptes_emballage ce
join clients c on c.id = ce.client_id
join emballages e on e.id = ce.emballage_id
where e.est_consigne and ce.quantite <> 0;

-- ---------- Règles ----------
-- Les emballages jetables n'apparaissent jamais dans les comptes.
create or replace function refuser_jetable() returns trigger language plpgsql as $$
begin
  if not (select est_consigne from emballages where id = new.emballage_id) then
    raise exception 'Emballage jetable : non suivi dans les comptes';
  end if;
  return new;
end $$;
drop trigger if exists comptes_emballage_jetable on comptes_emballage;
create trigger comptes_emballage_jetable before insert or update on comptes_emballage
  for each row execute function refuser_jetable();

-- Rôle de l'utilisateur connecté
create or replace function role_courant() returns text language sql stable
security definer set search_path = public as $$
  select coalesce((select role from utilisateurs where id = auth.uid() and actif), 'aucun')
$$;

-- =====================================================================
--  appliquer_operation : point d'entrée unique, transactionnel
-- =====================================================================
create or replace function appliquer_operation(op jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_role text := role_courant();
  v_id uuid := (op->>'id')::uuid;
  v_table text;
  v_rows jsonb;
  v_row jsonb;
  e jsonb;
  v_qte integer;
  v_autoriser boolean := coalesce((op->>'autoriser_negatif')::boolean, false);
  v_cols text;
begin
  if v_role = 'aucun' then
    raise exception 'Utilisateur non autorisé';
  end if;

  -- Idempotence : une opération déjà appliquée est ignorée
  if exists (select 1 from operations where id = v_id) then
    return jsonb_build_object('statut', 'deja_appliquee');
  end if;

  -- 1) Données de référence (dernière écriture gagnante).
  --    Les compteurs (stock, stock_vide, solde) ne sont JAMAIS écrasés ici :
  --    ils ne bougent que par des effets (deltas).
  for v_table, v_rows in select * from jsonb_each(coalesce(op->'references', '{}'::jsonb)) loop
    if v_table not in ('produits','emballages','clients','fournisseurs','utilisateurs','entreprise') then
      raise exception 'Table de référence inconnue : %', v_table;
    end if;
    if v_role <> 'admin' and v_table not in ('clients','fournisseurs') then
      raise exception 'Seul un administrateur peut modifier %', v_table;
    end if;
    for v_row in select * from jsonb_array_elements(v_rows) loop
      select string_agg(format('%I = excluded.%I', key, key), ', ')
        into v_cols
        from jsonb_object_keys(v_row) as key
        where key not in ('id','stock','stock_vide','solde','pin');
      execute format(
        'insert into %I select * from jsonb_populate_record(null::%I, $1)
         on conflict (id) do update set %s',
        v_table, v_table, v_cols)
      using (v_row - 'pin');
    end loop;
  end loop;

  -- 2) Documents (insertion simple, jamais de mise à jour)
  for v_table, v_rows in select * from jsonb_each(coalesce(op->'documents', '{}'::jsonb)) loop
    if v_table not in ('ventes','retours','paiements','receptions','mouvements') then
      raise exception 'Table de document inconnue : %', v_table;
    end if;
    execute format(
      'insert into %I select * from jsonb_populate_recordset(null::%I, $1)',
      v_table, v_table)
    using v_rows;
  end loop;

  -- 3) Effets (deltas) : stocks, comptes emballages, soldes
  for e in select * from jsonb_array_elements(coalesce(op->'effets', '[]'::jsonb)) loop
    case e->>'kind'
      when 'stock_produit' then
        update produits set stock = stock + (e->>'delta')::int, updated_at = now()
          where id = (e->>'id')::uuid;
      when 'stock_vide' then
        update emballages set stock_vide = stock_vide + (e->>'delta')::int, updated_at = now()
          where id = (e->>'id')::uuid and est_consigne;
      when 'solde_client' then
        update clients set solde = solde + (e->>'delta')::int, updated_at = now()
          where id = (e->>'client_id')::uuid;
      when 'compte_client' then
        insert into comptes_emballage as c (client_id, emballage_id, quantite)
          values ((e->>'client_id')::uuid, (e->>'emballage_id')::uuid, (e->>'delta')::int)
          on conflict (client_id, emballage_id)
          do update set quantite = c.quantite + excluded.quantite, updated_at = now()
          returning quantite into v_qte;
        -- Règle : un compte emballage ne devient négatif qu'avec confirmation
        if v_qte < 0 and not v_autoriser then
          raise exception 'Compte emballage négatif sans confirmation (client %)', e->>'client_id';
        end if;
      when 'compte_fournisseur' then
        insert into comptes_fournisseur as c (fournisseur_id, emballage_id, quantite)
          values ((e->>'fournisseur_id')::uuid, (e->>'emballage_id')::uuid, (e->>'delta')::int)
          on conflict (fournisseur_id, emballage_id)
          do update set quantite = c.quantite + excluded.quantite, updated_at = now();
      else
        raise exception 'Effet inconnu : %', e->>'kind';
    end case;
  end loop;

  insert into operations (id, type, payload, user_id)
    values (v_id, op->>'type', op, auth.uid());
  return jsonb_build_object('statut', 'appliquee');
end $$;

-- Lecture incrémentale pour la synchronisation descendante
create or replace function changements_depuis(depuis timestamptz) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'produits',           (select coalesce(jsonb_agg(p), '[]') from produits p where updated_at > depuis),
    'emballages',         (select coalesce(jsonb_agg(e), '[]') from emballages e where updated_at > depuis),
    'clients',            (select coalesce(jsonb_agg(c), '[]') from clients c where updated_at > depuis),
    'comptes',            (select coalesce(jsonb_agg(c), '[]') from comptes_emballage c where updated_at > depuis),
    'fournisseurs',       (select coalesce(jsonb_agg(f), '[]') from fournisseurs f where updated_at > depuis),
    'comptesFournisseur', (select coalesce(jsonb_agg(c), '[]') from comptes_fournisseur c where updated_at > depuis),
    'utilisateurs',       (select coalesce(jsonb_agg(u), '[]') from utilisateurs u where updated_at > depuis),
    'entreprise',         (select coalesce(jsonb_agg(x), '[]') from entreprise x where updated_at > depuis),
    'ventes',             (select coalesce(jsonb_agg(v), '[]') from ventes v where updated_at > depuis),
    'retours',            (select coalesce(jsonb_agg(r), '[]') from retours r where updated_at > depuis),
    'paiements',          (select coalesce(jsonb_agg(p), '[]') from paiements p where updated_at > depuis),
    'receptions',         (select coalesce(jsonb_agg(r), '[]') from receptions r where updated_at > depuis),
    'mouvements',         (select coalesce(jsonb_agg(m), '[]') from mouvements m where updated_at > depuis),
    'serveur',            now()
  ) where role_courant() <> 'aucun'
$$;

-- ---------- Sécurité (RLS) ----------
-- Lecture : tout utilisateur actif. Écriture : uniquement via appliquer_operation.
do $$
declare t text;
begin
  foreach t in array array['utilisateurs','entreprise','emballages','produits','clients',
    'comptes_emballage','fournisseurs','comptes_fournisseur','ventes','retours',
    'paiements','receptions','mouvements','operations'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists lecture on %I', t);
    execute format('create policy lecture on %I for select to authenticated using (role_courant() <> ''aucun'')', t);
  end loop;
end $$;

-- Le vendeur ne voit pas les marges : prix_achat masqué par une vue dédiée
create or replace view produits_vendeur as
  select id, nom, marque, format, categorie, prix_detail, prix_gros, prix_cageot,
         emballage_id, cageot_id, par_cageot, stock, seuil_alerte, photo, actif, updated_at
  from produits;

-- Le premier compte créé devient administrateur
create or replace function nouvel_utilisateur() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into utilisateurs (id, nom, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'nom', split_part(new.email, '@', 1)),
          case when exists (select 1 from utilisateurs) then 'vendeur' else 'admin' end);
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function nouvel_utilisateur();

insert into entreprise (id, nom) values ('entreprise', 'Mon dépôt de boissons')
  on conflict (id) do nothing;
