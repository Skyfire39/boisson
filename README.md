# Boissons & Emballages

Application web (PWA) de **vente de boissons en gros et de gestion des emballages consignés** pour un grossiste à Madagascar. Pensée pour le téléphone, au style iOS (Human Interface Guidelines), entièrement en français, montants en Ariary.

## Démarrer

```bash
npm install
npm run dev
```

Ouvrir http://localhost:3000. Au premier lancement, l'application crée des **données de démonstration** (10 boissons, 4 types d'emballage, 5 clients, 3 semaines de ventes) et deux comptes :

| Utilisateur | Rôle | Code |
|---|---|---|
| Gérant | Administrateur | 1234 |
| Vendeur | Vendeur (ne voit pas les marges, ne modifie pas les prix) | 0000 |

Changez les codes dans **Paramètres → Utilisateurs**.

## Modules

- **Vente** : client ou passager, ajout à l'unité / au cageot avec grands boutons + / −, calcul automatique des bouteilles et cageots consignés, vides rapportés en échange, achat définitif d'emballages, remise (admin), paiement espèces / MVola / Orange Money / Airtel Money / crédit (partiel possible), monnaie à rendre, utilisation de l'avoir.
- **Facture PDF** : A4 et ticket 80 mm, numéro `FAC-2026-0001`, tableau boissons + emballages, totaux, montant en lettres, situation des emballages du client ; télécharger, imprimer, partager (partage natif ou WhatsApp).
- **Retour d'emballages** : déconsignation en espèces ou sur le compte, casse / manquants payés au prix de l'emballage moins la consigne déjà versée, achat définitif des emballages gardés, reçu PDF.
- **Clients** : fiche, compte emballage (quantités et valeur), solde (dette / avoir), historique, encaissement de paiements, reprise de compte.
- **Emballages** : types paramétrables (consigne, prix d'achat définitif, consigné / jetable), vides en magasin, emballages chez les clients.
- **Stock** : pleins et vides, casse, inventaire, ajustements, mouvements tracés (date, utilisateur), réception fournisseur avec consigne fournisseur et retour des vides.
- **Tableau de bord** : ventes du jour / de la semaine / du mois (liquide séparé de la consigne), graphique 14 jours, tops, débiteurs, alertes de stock.
- **Paramètres** : entreprise (logo, NIF, STAT, RCS), utilisateurs et rôles, export CSV pour Excel, sauvegarde / restauration.

## Règles de calcul

Toutes dans [lib/calc.ts](lib/calc.ts), testées dans [lib/calc.test.ts](lib/calc.test.ts) :

- Consigne due = (emballages consignés sortis − vides rendus) × consigne unitaire, pour les bouteilles comme pour les cageots.
- Un compte emballage ne devient négatif qu'après confirmation.
- Un emballage acheté définitivement sort du compte et n'est plus remboursé.
- Les emballages jetables (canette, PET, tetra) ne sont jamais consignés ni suivis.

Exemple : 2 cageots de THB GM (20 bouteilles, 76 000 Ar le cageot), 30 vides GM et 1 cageot rapportés → liquide 152 000 + consigne (40 × 1 000 + 2 × 8 000) − vides (30 × 1 000 + 8 000) = **170 000 Ar** ; le client détient ensuite 10 bouteilles et 1 cageot de plus.

## Architecture

- **Local d'abord** : les données vivent dans IndexedDB ([lib/db.ts](lib/db.ts)). Tout fonctionne sans réseau ; le service worker ([public/sw.js](public/sw.js)) met l'application en cache.
- **Opérations transactionnelles** ([lib/ops.ts](lib/ops.ts)) : chaque vente, retour, paiement, réception ou mouvement écrit documents, stocks, comptes emballages et soldes dans une seule transaction, puis dépose l'opération dans une file d'attente.
- **Supabase** ([supabase/schema.sql](supabase/schema.sql)) : la file est envoyée à la fonction `appliquer_operation`, qui rejoue l'opération dans une transaction PostgreSQL. Les effets sont des deltas (+/−) et chaque opération a un identifiant : l'envoi est idempotent et l'ordre d'arrivée entre appareils n'a pas d'importance.
- [lib/supabase.test.ts](lib/supabase.test.ts) rejoue toutes les opérations de la démo sur le vrai schéma (PostgreSQL en WebAssembly via PGlite) et vérifie que stocks, comptes et soldes sont identiques à la base locale.

## Activer Supabase (facultatif)

1. Créer un projet Supabase et exécuter `supabase/schema.sql` dans l'éditeur SQL.
2. Copier `.env.example` en `.env.local` et renseigner `NEXT_PUBLIC_SUPABASE_URL` et `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
3. Créer les utilisateurs dans Authentication → Users. Le premier compte devient administrateur, les suivants vendeurs (modifiable dans Paramètres).
4. Se connecter, puis charger les données (ou les saisir) : elles se synchronisent automatiquement au retour du réseau.

Sans ces variables, l'application reste en mode 100 % local (comptes à code PIN).

## Déployer sur Vercel

Importer le dépôt dans Vercel (framework Next.js détecté). Ajouter les deux variables Supabase si vous l'utilisez. HTTPS est requis pour installer la PWA sur le téléphone (« Ajouter à l'écran d'accueil »).

## Tests

```bash
npm test
```

## Limites connues

- La numérotation des factures est tenue par appareil. Les compteurs sont recalés à chaque synchronisation, mais deux appareils **hors ligne en même temps** peuvent produire le même numéro ; l'opération en conflit reste alors en attente et l'erreur s'affiche dans l'indicateur de synchronisation.
- Côté Supabase, le vendeur peut techniquement lire `prix_achat` par l'API (la restriction est appliquée dans l'interface ; une vue `produits_vendeur` sans ce champ est fournie).
- La synchronisation Supabase (authentification et appels réseau) n'a pas encore été testée sur un vrai projet Supabase : seul le schéma SQL a été validé, avec PGlite.
