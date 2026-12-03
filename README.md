# BLUE — Site de l'ONG

Site web de l'ONG **BLUE** (Côte d'Ivoire) : vitrine, recrutement de bénévoles,
bénévole du mois, formations en ligne (BLUE Academy) et assistant IA
**MR BLUE**. Le site est piloté entièrement depuis un panneau d'administration,
sans toucher au code.

## Technologie

- **Next.js 15** (App Router) + **React 19**, en JavaScript
- **Tailwind CSS v4**, framer-motion, FontAwesome
- **Données** : fichiers JSON locaux dans `data/` (mode « local ») ; branchement
  Supabase préparé pour la phase 7
- **IA** : Groq et/ou Google Gemini (clés gratuites)
- Interface 100 % en français

## Installation

```bash
pnpm install
cp .env.example .env.local   # puis remplir les valeurs
pnpm dev                     # http://localhost:3000
```

| Commande | Rôle |
| --- | --- |
| `pnpm dev` | Serveur de développement |
| `pnpm build` | Build de production (vérification principale) |
| `pnpm start` | Lancer le build de production |
| `pnpm hash:password` | Génère le mot de passe admin chiffré (`ADMIN_PASSWORD_HASH`) |
| `pnpm seed:admin` | Crée le compte admin en base (mode Supabase, phase 7) |

`pnpm lint` ne fonctionne pas (ESLint 9 + configuration héritée) — le lint est
ignoré au build ; on vérifie avec `pnpm build`.

## Mode local (par défaut)

Avec `DATA_DRIVER=local`, aucune base de données externe n'est requise :

- les contenus et réglages sont stockés en JSON dans `data/` (ignoré par git) ;
- les fichiers téléversés (images, vidéos) vont dans `public/uploads/` ;
- les pièces jointes de candidatures vont dans `data/recruitment-files/` et les
  captures de paiement dans `data/payment-files/` (privés, jamais servis publiquement) ;
- si `data/` est absent ou sur un disque en lecture seule (Vercel), le site
  public s'affiche avec les **valeurs par défaut** (3 formations d'amorçage,
  bénévole d'amorçage, textes par défaut) et les écritures admin renvoient
  une erreur explicite.

Pour repartir de zéro : supprimer le dossier `data/`.

## Variables d'environnement

Copier `.env.example` vers `.env.local`. Toutes les variables :

| Variable | Rôle | Obligatoire |
| --- | --- | --- |
| `DATA_DRIVER` | `local` (défaut) ou `supabase` (phase 7) | non |
| `AUTH_SECRET` | Secret de signature des sessions admin (8 h). Générer : `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` | oui |
| `ADMIN_EMAIL` | Email du compte admin (mode local) | oui |
| `ADMIN_PASSWORD_HASH` | Hash bcrypt du mot de passe admin. **Piège** : dans `.env.local`, chaque `$` doit être échappé en `\$` ; `pnpm hash:password` affiche la ligne prête à coller. Sur Vercel, coller le hash brut. | oui |
| `GROQ_API_KEY` | Clé Groq pour MR BLUE (gratuite : https://console.groq.com) | pour le chat |
| `GEMINI_API_KEY` | Clé Google Gemini (gratuite : https://aistudio.google.com/apikey). `GOOGLE_GENERATIVE_AI_API_KEY` accepté en alias. | pour la génération IA |
| `GEMINI_MODEL` | Modèle Gemini utilisé si le champ est vide dans les Réglages IA | non |
| `GROQ_MODEL` | Idem pour Groq | non |
| `NEXT_PUBLIC_SUPABASE_URL` | URL du projet Supabase | phase 7 |
| `SUPABASE_SERVICE_ROLE_KEY` | Clé service_role — **jamais préfixée `NEXT_PUBLIC_`** | phase 7 |
| `ADMIN_SEED_EMAIL` / `ADMIN_SEED_PASSWORD` | Utilisées une fois par `pnpm seed:admin` | phase 7 |

## Le panneau d'administration

Connexion sur `/admin` avec `ADMIN_EMAIL` / mot de passe. Chaque section :

- **Tableau de bord** — chiffres clés (membres, recrutements, conversations, paiements en attente).
- **Contenu** — tous les textes et images du site public, page par page ; chaque bloc a un bouton « Rétablir par défaut ».
- **Médias** — bibliothèque de fichiers (téléverser, chercher, voir où un fichier est utilisé, supprimer).
- **Bénévole du mois** — créer la fiche du bénévole mis à l'honneur, la publier et planifier la notification ; archivage automatique des anciennes.
- **Recrutement** — formulaires de candidature (bénévolat, stage, partenariat…) : création, duplication, dates de visibilité/candidature, champs personnalisés, boutons-liens, pièces jointes ; suivi des candidatures (accepter, créer une fiche membre, exporter).
- **Formations** — BLUE Academy : créer une formation à la main **ou depuis un PDF/DOCX généré par IA**, organiser modules/quiz/certificat, prix et seuil de réussite, publier ; suivi des inscriptions, demandes de certificats et **paiements Mobile Money** (valider/refuser).
- **Membres** — annuaire : ajouter, importer un CSV, statuts (actif, en cours, inactif), codes d'accès à l'espace apprenant, rattacher à une formation.
- **MR BLUE** — pilotage complet du chatbot (voir ci-dessous).
- **Journal** — historique des connexions admin et de toutes les actions effectuées dans le panneau (qui a fait quoi, avant/après), exportable en CSV.
- **Webmaster** — réglages techniques : coordonnées et réseaux sociaux affichés sur le site, couleurs, polices, départements, clés IA.

## MR BLUE

Le chatbot visible en bas à droite du site se configure dans **Admin → MR BLUE** :

- **Connaissances** — ce que MR BLUE sait de l'ONG, en blocs modifiables (organisation, mission, recrutement, Academy, FAQ…) : activer/désactiver un bloc, réordonner, « Rétablir par défaut » par bloc. Un aperçu montre le **contexte automatique** recalculé à chaque conversation (coordonnées webmaster, formations publiées et leur prix, recrutements ouverts, bénévole du mois publié) — il n'est jamais périmé.
- **Réglages** — afficher/masquer la bulle (globalement ou par page), message d'accueil, questions de profil, suggestions de questions, fournisseur et modèle d'IA, température, message si l'IA est indisponible.
- **Tester** — conversation de test avec les réglages en cours d'édition et un profil fictif, sans rien enregistrer dans les statistiques.
- **Conversations** — historique des échanges réels : recherche, filtres de dates, statistiques, export CSV, suppression, « Créer une fiche membre » depuis un profil de visiteur.

## Règles d'accès aux formations

Chaque formation a un prix non-membre (`price_fcfa`) :

- **0 FCFA** → gratuite pour tout le monde ;
- **prix > 0** → gratuite pour les **membres actifs** connectés (code d'accès) ; les non-membres voient un écran de paiement avec 3 choix (payer par Mobile Money, devenir membre, contacter l'ONG) ;
- le paiement est manuel : le visiteur déclare sa référence de transaction, l'admin valide dans **Formations → Paiements** et l'accès s'ouvre ;
- après le quiz réussi (seuil configurable), un **certificat** est demandé puis validé par l'admin.

## Passage à Supabase (phase 7)

Le schéma SQL est prêt dans `supabase/migrations/` (`0001` à `0011`, à jouer
dans l'ordre dans l'éditeur SQL du projet). La couche `lib/data/` isole
déjà tout accès aux données : la phase 7 consiste à implémenter le pilote
`lib/data/supabase/` (squelette présent), à créer les buckets Storage
(`uploads` public, `recruitment-files` et `payment-files` privés) puis à
passer `DATA_DRIVER=supabase`. Inventaire détaillé dans
`docs/PHASE-7-PREPARATION.md`.

## Sécurité (résumé)

- Toutes les écritures admin : session JWT + `logAdminAction` (journal).
- Routes publiques : jamais de brouillon, de candidature, de bonne réponse
  de quiz avant soumission, d'URL de bouton-lien, de code d'accès ni de
  pièces jointes ; profils chat relus côté serveur depuis la session.
- MR BLUE : 20 messages / 10 min par session et IP, 1 000 caractères max,
  historique limité aux 20 derniers messages.
- Candidatures et paiements : anti-spam par IP, fichiers stockés hors `public/`.

## Guide pour les administrateurs non-techniques

Voir **`docs/GUIDE-ADMIN.md`**.
