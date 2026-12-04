# Guide de l'administrateur — Site BLUE

Ce guide est destiné aux membres de l'ONG qui gèrent le site, sans
connaissance technique. Toutes les actions se font dans le panneau
d'administration.

## Se connecter

1. Aller sur **`votresite.org/admin`**.
2. Choisir votre **département** puis saisir votre **email** et votre
   **mot de passe**.
3. La session dure **8 heures** ; ensuite il faut se reconnecter.
4. Pour se déconnecter : bouton en bas à gauche du panneau.

> Chaque action que vous faites dans l'admin est enregistrée dans le
> **Journal** (qui, quoi, avant/après). En cas d'erreur, le webmaster peut
> retrouver ce qui a été modifié.

## Modifier un texte ou une image du site

1. Aller dans **Contenu** (menu latéral).
2. Choisir la page à modifier (Accueil, À propos, Recrutement…).
3. Chaque bloc de la page est listé : cliquez, modifiez le texte, ou
   remplacez l'image via le **sélecteur de médias**.
4. **Enregistrer** — le changement est visible immédiatement sur le site.
5. Le bouton **« Rétablir par défaut »** redonne au bloc sa valeur d'origine.

> Les images et fichiers se téléversent dans **Médias** (ou directement
> depuis le sélecteur). Poids maximal affiché dans l'écran de téléversement.

## Publier un bénévole du mois

1. **Bénévole du mois → Nouvelle fiche** (ou dupliquer une fiche existante).
2. Remplir prénom, nom, localisation, actions réalisées, photo.
3. **Publier** : la fiche apparaît sur la page Bénévolat et dans les
   informations que connaît MR BLUE.
4. Une notification peut être **planifiée** (dates de début et de fin) :
   tant qu'elle est active, le bandeau du site met en avant le bénévole.
5. L'ancienne fiche publiée est archivée automatiquement — on peut la
   **republier** d'un clic.

## Créer un recrutement

1. **Recrutement → Nouveau formulaire**.
2. Choisir le type (bénévolat, stage, partenariat, autre), le titre, la
   description, l'image de couverture.
3. Définir les **dates** : quand le formulaire devient visible sur le site,
   et quand les candidatures ouvrent/ferment.
4. Ajouter les **champs** du formulaire (texte, email, téléphone, fichier…).
5. Des **boutons-liens** peuvent diriger les candidats vers un lien externe
   (form Google, WhatsApp…) — ces liens ne sont jamais affichés par
   MR BLUE, uniquement sur la page du recrutement.
6. Les **candidatures** arrivent dans l'onglet du formulaire : on peut les
   lire, télécharger les pièces jointes, les **exporter en CSV**, les
   **accepter** ou créer directement une **fiche membre**.

## Valider un paiement de formation

Quand un visiteur paie une formation par Mobile Money, il déclare sa
référence de transaction (avec capture facultative).

1. **Formations → Paiements** : la demande apparaît avec le statut
   *« En attente »*.
2. Vérifier la référence auprès de l'opérateur (Orange Money, MTN, Wave…).
3. **Valider** : le visiteur obtient l'accès à la formation immédiatement.
   **Refuser** : la demande passe en refusée (motif visible).

## Créer une formation depuis un PDF

1. **Formations → Nouvelle formation → Générer par IA**.
2. Téléverser le document (PDF ou Word) contenant le contenu de la formation.
3. L'IA propose un plan : titre, modules, quiz, glossaire.
4. Relire et ajuster chaque élément, choisir le **prix non-membre**
   (0 = gratuit pour tous) et le **seuil de réussite** du quiz.
5. **Publier** : la formation apparaît dans l'Academy. Les membres actifs
   y accèdent gratuitement ; les autres paient le prix affiché.

## Piloter MR BLUE (Admin → MR BLUE)

- **Connaissances** : modifiez ce que le chatbot sait de l'ONG. Chaque bloc
  peut être activé/désactivé, réordonné et remis à sa valeur par défaut.
  Le cadre *« Contexte automatique »* montre les informations toujours à
  jour (formations, recrutements ouverts, contacts) : il n'y a rien à faire.
- **Réglages** : afficher ou masquer la bulle, changer le message
  d'accueil, les questions posées au visiteur et les suggestions.
- **Tester** : essayez vos modifications avant de les publier (rien n'est
  enregistré dans les statistiques).
- **Conversations** : consultez les échanges réels, exportez les profils
  en CSV, créez une fiche membre depuis un visiteur, supprimez une
  conversation.

## Consulter le journal

**Journal** liste toutes les connexions et actions de l'admin.
Filtrez par personne, module ou date ; exportez en CSV si besoin.

## Questions fréquentes

- **Le site n'affiche plus mes modifications** → vérifiez que vous avez
  bien cliqué *Enregistrer* / *Publier*.
- **MR BLUE ne répond plus** → la clé IA est peut-être épuisée ; voyez
  avec le webmaster (une deuxième clé peut être configurée, la bascule
  est automatique).
- **J'ai supprimé quelque chose par erreur** → le webmaster peut
  retrouver l'action dans le Journal.

## Espace de stockage et nettoyage (Admin → Stockage)

Quand le site est branché sur Supabase, l'espace n'est pas illimité
(500 Mo de base + 1 Go de fichiers sur le plan gratuit).

- **Vue d'ensemble** : deux jauges (base de données, fichiers) passent du
  vert à l'orange (70 %) puis au rouge (90 %). En dessous, le détail par
  table et par espace de fichiers, et l'historique sur 90 jours avec une
  estimation de la date de saturation. Le bouton *Actualiser* relance le
  calcul (mis en cache 10 minutes).
- **Bandeau d'alerte** : au-dessus de 80 %, un bandeau orange apparaît en
  haut de toutes les pages de l'admin (rouge au-dessus de 95 %).
- **Libérer de l'espace** : chaque outil affiche d'abord un *aperçu*
  (nombre d'éléments, espace libéré, liste détaillée) avant toute
  suppression. Les grosses purges demandent de taper « SUPPRIMER » et
  certaines imposent un export CSV préalable (journal des connexions).
  Jamais proposés à la suppression : membres, paiements, certificats,
  formations publiées, contenu du site, réglages.
- **Sécurité du compte** (Webmaster) : changement de mot de passe et
  d'adresse e-mail de connexion, déconnexion de toutes les sessions
  (utile quand quelqu'un quitte l'ONG).
