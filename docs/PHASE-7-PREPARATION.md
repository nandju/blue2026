# Préparation de la phase 7 — Passage à Supabase

Inventaire dressé à la fin de la phase 6. La phase 7 consiste à implémenter
le pilote `lib/data/supabase/` (squelette présent) puis à passer
`DATA_DRIVER=supabase`.

## 1. Migrations existantes (à jouer dans l'ordre)

| # | Fichier | Contenu |
| --- | --- | --- |
| 0001 | `init.sql` | `users` (admins), `courses`, `registrations`, `quiz_results`, `certificate_requests`, `chat_users`, `chat_messages`, `volunteer_of_month` |
| 0002 | `admin_journal.sql` | `admin_login_logs`, `admin_activity_logs` (journal des connexions et actions) |
| 0003 | `content_settings.sql` | `site_content`, `site_settings` (clé → valeur jsonb) |
| 0004 | `media.sql` | `media` (bibliothèque de fichiers) |
| 0005 | `audit_columns.sql` | Colonnes `created_by_*` / `updated_by_*` sur `courses`, `volunteer_of_month`, `certificate_requests` |
| 0006 | `projects.sql` | `projects` |
| 0007 | `volunteer_of_month_v2.sql` | Historique + notification planifiée (popup/bannière/pétales, fréquence, dates) ; migration `active` → `published` |
| 0008 | `recruitment.sql` | `recruitment_forms`, `recruitment_submissions`, `recruitment_status_history`, `recruitment_link_clicks` |
| 0009 | `members_learners_payments.sql` | `members`, `member_sequence`, `learner_sessions`, `course_access`, `payments` |
| 0010 | `courses_v2.sql` | `courses` : statut, `source_pdf`, `cover`, seuil, durée quiz, objectifs, glossaire, métadonnées IA ; table `learner_progress` |
| 0011 | `mrblue_chat_member.sql` | Origine `'mrblue'` sur `members`, lien `members.chat_user_id` ↔ `chat_users.member_id` |

## 2. Domaines `lib/data/` → tables

| Domaine (interface) | Table(s) | Migration | Fichiers locaux couverts |
| --- | --- | --- | --- |
| `content` | `site_content` | 0003 | `content.json` |
| `settings` | `site_settings` | 0003 | `settings.json` (dont `mrblue` : connaissances + réglages chat, pas de DDL) |
| `projects` | `projects` | 0006 | `projects.json` |
| `media` | `media` | 0004 | `media.json` + fichiers (voir §3) |
| `volunteers` | `volunteer_of_month` | 0001 + 0005 + 0007 | `volunteers.json` |
| `recruitment` | `recruitment_forms`, `recruitment_submissions`, `recruitment_status_history`, `recruitment_link_clicks` | 0008 | `recruitment*.json` |
| `members` | `members`, `member_sequence`, `course_access`, `learner_sessions` | 0009 + 0011 | `members.json`, `member-sequence.json`, `course-access.json` |
| `courses` | `courses` | 0001 + 0005 + 0010 | `courses.json` |
| `progress` | `learner_progress` | 0010 | `learner-progress.json` |
| `registrations` | `registrations` | 0001 | `registrations.json` |
| `quizResults` | `quiz_results` | 0001 | `quiz-results.json` |
| `certificates` | `certificate_requests` | 0001 + 0005 | `certificate-requests.json` |
| `payments` | `payments` | 0009 | `payments.json` + captures (voir §3) |
| `chat` | `chat_users`, `chat_messages` | 0001 + 0011 | `chat-users.json`, `chat-messages.json` |
| `adminLog` | `admin_login_logs`, `admin_activity_logs` | 0002 | `admin-logins.json`, `admin-activities.json` |
| `adminAccount` | `users` | 0001 | `ADMIN_EMAIL`/`ADMIN_PASSWORD_HASH` (env) |

**Tous les domaines ont une migration.** Reste à traiter :

- `member_sequence` : la génération de numéros de membre est une séquence
  applicative — prévoir une fonction SQL ou un `update … returning` transactionnel.
- `settings.mrblue` : simple ligne `site_settings` (clé `mrblue`, jsonb) —
  rien à créer, mais vérifier que le pilote supabase lit les schémas zod.

## 3. Dépendances au système de fichiers → Supabase Storage

| Emplacement | Usage | Bucket à créer |
| --- | --- | --- |
| `data/*.json` | Toutes les données | → tables ci-dessus |
| `public/uploads/` | Médias publics (images, vidéos, PDF servis par `app/uploads/[...path]`) | bucket **`uploads` public** ; `media.saveFile`/`openFile`/`deleteFile` deviennent des appels Storage ; la route `/uploads/[...path]` redirige vers l'URL publique Supabase (ou devient un proxy signé si bucket privé) |
| `data/recruitment-files/` | Pièces jointes de candidatures (admin uniquement) | bucket **`recruitment-files` privé** ; servir via URL signée dans `app/api/admin/recruitment/files/[name]` |
| `data/payment-files/` | Captures de paiement (admin uniquement) | bucket **`payment-files` privé** ; idem dans `app/api/admin/payments/screenshot/[name]` |
| `media.openFile` (lecture PDF) | `courseGenerator.server.js` lit le PDF source pour l'IA | télécharger depuis Storage dans la méthode `openFile` du pilote supabase (conserver la même signature de retour) |

Fichiers touchés : `lib/data/local/media.js` (référence pour `resolveUpload`,
Range, MIME), `lib/data/local/recruitment.js` (`filesPathOf`,
`saveSubmissionFile`), `lib/data/local/payments.js` (`saveScreenshot`,
`PAYMENT_FILES_DIR`), `lib/ai/courseGenerator.server.js` (appelle
`media.openFile`).

## 4. Routes à risque > 60 s sur Vercel (hobby = 60 s max par fonction)

| Route | Risque | Solution proposée |
| --- | --- | --- |
| `POST /api/admin/courses/generate` | **Élevé** — lecture PDF + génération IA complète (plan, modules, quiz) peut dépasser 60 s | Job asynchrone : la route crée un enregistrement `course_generation_jobs` (statut `pending`) et répond 202 ; un Supabase Edge Function (ou cron Vercel) exécute la génération et écrit le résultat ; le client interroge `GET /api/admin/courses/generate/[jobId]` toutes les 3 s. Alternative simple : `export const maxDuration = 300` sur Pro/Fluid, mais le job reste la solution pérenne |
| `POST /api/admin/courses/[id]/ai` | Moyen — régénération partielle par IA | Même approche job si la régénération porte sur la formation entière ; sinon `maxDuration` suffit |
| `POST /api/chat` | Faible — réponse streamée, ~2–5 s | Aucune action ; vérifier que le streaming fonctionne sous `maxDuration` par défaut |

Autres pistes : déplacer les compteurs en mémoire (`loginRateLimit`,
`submissionRateLimit`, rate-limit du chat) vers une table ou Upstash —
les limites en mémoire ne couvrent qu'une instance Vercel.

## 5. Points d'attention supplémentaires

- `learner_sessions` existe déjà (0009) pour remplacer le cookie/JWT apprenant.
- Les exports CSV (`/api/admin/*/export`) font des lectures complètes :
  prévoir `select` paginés dans le pilote.
- `seed:admin` est prêt : tester `pnpm seed:admin` avec un projet Supabase réel.
- Vercel : ne pas oublier `AUTH_SECRET`, `ADMIN_EMAIL`+hash brut (sans `\$`),
  les clés IA, et les deux variables Supabase en env de production.
