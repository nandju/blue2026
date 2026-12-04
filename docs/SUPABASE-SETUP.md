# Mise en place Supabase (phase 7)

Le site peut fonctionner en deux modes : `DATA_DRIVER=local` (fichiers JSON)
et `DATA_DRIVER=supabase` (base Postgres + Storage Supabase). Ce guide couvre
le passage en mode Supabase.

**Important : le site n'utilise PAS Supabase Auth.** Pas d'inscription, pas de
lien magique, pas de confirmation par e-mail. Supabase sert uniquement de base
de données (clé service) et de stockage. Le compte administrateur reste unique
(identifiants `ADMIN_EMAIL` / `ADMIN_PASSWORD_HASH`, ou ceux enregistrés dans
la table `admin_credentials` depuis l'admin).

## 1. Créer le projet

1. [supabase.com](https://supabase.com) → **New project** (plan gratuit suffit).
2. Relever dans **Project Settings → API** :
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `service_role` (ou clé secrète `sb_secret_…`) → `SUPABASE_SERVICE_ROLE_KEY`
     — **jamais préfixée `NEXT_PUBLIC_`** : elle contourne toute la sécurité.

## 2. Désactiver les inscriptions (obligatoire)

Le site ne se sert pas de Supabase Auth, mais un projet exposé accepte par
défaut la création de comptes. À fermer :

1. **Authentication → Sign In / Providers** (ou **Authentication → Providers**
   selon la version) : désactiver le fournisseur **Email**.
2. Dans la même page, décocher **« Allow new users to sign up »**.
3. Aucune clé `anon` n'est utilisée par le site : toutes les tables ont le RLS
   activé sans policy publique, et `EXECUTE` est révoqué sur les fonctions SQL
   pour `anon` et `authenticated`.

## 3. Exécuter les migrations

1. Ouvrir **SQL Editor** dans le dashboard Supabase.
2. Copier le contenu complet de `docs/SUPABASE-SETUP.sql` (les 12 migrations
   dans l'ordre, buckets Storage inclus) et l'exécuter.
3. **En cas d'erreur au milieu** : les migrations sont idempotentes. Repérez le
   bloc fautif (le message indique la ligne), corrigez-le, puis ré-exécutez
   uniquement la migration concernée — ou relancez tout le fichier, les objets
   déjà créés sont ignorés (`if not exists`, `create or replace`).

La migration 0012 crée aussi les buckets : `uploads` (public, 50 Mo max),
`recruitment-files` et `payment-files` (privés, URL signées de 5 minutes
générées côté serveur uniquement).

## 4. Migrer les données locales

```bash
pnpm migrate:local-to-supabase --dry-run   # aperçu, aucune écriture
pnpm migrate:local-to-supabase            # transfert réel
```

Transfère `data/*.json` → tables, `public/uploads/` → bucket `uploads`,
`data/recruitment-files/` et `data/payment-files/` → buckets privés.
Idempotent : relançable sans doublons. Le rapport final liste les éléments
créés, ignorés et les erreurs. Les URL `/uploads/…` n'ont pas à être réécrites
(la route `/uploads/[...path]` redirige vers l'URL publique du bucket).

## 5. Activer

```
DATA_DRIVER=supabase
NEXT_PUBLIC_SUPABASE_URL=...
SUPABASE_SERVICE_ROLE_KEY=...
```

- En local : `pnpm dev`, puis vérifier le site + l'admin.
- Si Supabase est injoignable, le site public affiche les valeurs par défaut
  (comme sans `data/` en local) au lieu d'une erreur.

## 6. Compte administrateur

- `ADMIN_EMAIL` + `ADMIN_PASSWORD_HASH` restent les identifiants de secours.
- Si des identifiants ont été enregistrés depuis **/admin/webmaster → Sécurité
  du compte**, ils sont dans la table `admin_credentials` (une ligne) et
  **prennent le dessus** sur les variables d'environnement.
- **Mot de passe perdu ?** Dans Supabase : **Table Editor → admin_credentials →
  supprimer la ligne** (ou `delete from admin_credentials;` dans l'éditeur
  SQL). La connexion retombe alors sur `ADMIN_EMAIL` / `ADMIN_PASSWORD_HASH`.
- `pnpm seed:admin` (avec `ADMIN_SEED_EMAIL`/`ADMIN_SEED_PASSWORD`) écrit la
  ligne `admin_credentials` directement — utile pour une première mise en
  production.

## 7. Vercel

Variables à ajouter (Production **et** Preview) :

| Variable | Où la trouver | Visibilité |
| --- | --- | --- |
| `DATA_DRIVER` | valeur `supabase` | publique |
| `NEXT_PUBLIC_SUPABASE_URL` | Project Settings → API | publique |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API → service_role | **secrète** |
| `AUTH_SECRET` | `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` | secrète |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD_HASH` | hash via `pnpm hash:password` — coller **brut, sans les `\`** | secrètes |
| `GROQ_API_KEY`, `GEMINI_API_KEY` | consoles Groq / AI Studio | secrètes |
| `CRON_SECRET` | chaîne aléatoire libre | secrète |

`vercel.json` déclare un cron quotidien (`/api/cron/daily`, 6 h) qui fait une
vraie requête sur la base — le plan gratuit met en pause un projet inactif une
semaine — et enregistre le relevé journalier d'espace (`usage_snapshots`).

## 8. Ordre de déploiement conseillé

1. `SUPABASE-SETUP.sql` exécuté → buckets créés.
2. `pnpm migrate:local-to-supabase --dry-run` puis réel.
3. `DATA_DRIVER=supabase` en local + tests du site et de l'admin.
4. Variables Vercel (Production + Preview).
5. Déploiement de prévisualisation sur la branche → tests.
6. Fusion dans `main`.
