// Valeurs par défaut indépendantes du pilote de données. Elles sont utilisées
// tant que rien n'a été modifié depuis l'admin, ou si les données sont absentes.

// "Autre" n'est pas stocké : il est toujours ajouté à la fin de la liste et
// impose alors un champ libre.
export const OTHER_DEPARTMENT = "Autre";

import { DEFAULT_COLORS } from "@/lib/colors";
import { DEFAULT_FONTS } from "@/lib/content/fonts";
import { DEFAULT_SITE_CONTACT, DEFAULT_SITE_IDENTITY, DEFAULT_SITE_SOCIALS } from "@/lib/content/defaults";

export const DEFAULT_SETTINGS = {
  departments: [
    "Présidence",
    "Secrétariat général",
    "Trésorerie",
    "Communication",
    "Recrutement",
    "Formation",
    "Projets & Terrain",
    "Partenariats",
  ],
  // Identité du site (webmaster)
  identity: DEFAULT_SITE_IDENTITY,
  // Coordonnées publiques (footer, contact, JSON-LD)
  contact: DEFAULT_SITE_CONTACT,
  // Réseaux sociaux : chaîne vide = réseau masqué
  socials: DEFAULT_SITE_SOCIALS,
  // Polices : { heading, body } — ids de lib/content/fonts.js
  fonts: DEFAULT_FONTS,
  // Couleurs : { primary, secondary, dark } en hex
  colors: DEFAULT_COLORS,
  // Quotas de stockage (/admin/stockage) — plan gratuit Supabase par défaut.
  storage: {
    dbQuotaMb: 500,
    fileQuotaMb: 1024,
  },
  // Paiements manuels Mobile Money (BLUE Academy, phase 5A)
  payments: {
    // Chaque opérateur : activable, numéro de réception affiché au payeur.
    operators: {
      orange: { enabled: false, number: "" },
      mtn: { enabled: false, number: "" },
      moov: { enabled: false, number: "" },
      wave: { enabled: false, number: "" },
    },
    beneficiary: "Association BLUE",
    instructions: "Effectuez le transfert au numéro indiqué, puis renseignez la référence de transaction ci-dessous.",
    verificationDelay: "Votre paiement est vérifié sous 24 à 48 heures.",
    // Modèle du message d'accès copié pour le nouvel apprenant.
    accessMessageTemplate:
      "Bonjour {prénom}, votre accès BLUE Academy : identifiant {identifiant}, code {code}. Connectez-vous sur {lien}",
  },
  // Génération de formations par IA (phase 5B) : fournisseur principal +
  // modèle par fournisseur. Bascule automatique si la clé du principal manque.
  // Modèle vide = variable d'env (GEMINI_MODEL / GROQ_MODEL) puis défaut intégré.
  ai: {
    provider: "google",
    models: {
      google: "",
      groq: "",
    },
  },
  // MR BLUE (phase 6) : base de connaissances en blocs (ordre + interrupteur)
  // et réglages du chat. Les RÈGLES DE COMPORTEMENT restent dans le code
  // (lib/ai/mrblue.server.js) — jamais modifiables depuis l'admin.
  mrblue: {
    knowledge: [
      {
        id: "organisation",
        title: "Organisation",
        enabled: true,
        content:
          "Nom complet : BLUE (Blue Makers)\nType : Organisation Non Gouvernementale (ONG)\nFondée : Janvier 2022\nSiège : Abidjan, Côte d'Ivoire\nSite web : www.bluemakers.net",
      },
      {
        id: "mission",
        title: "Mission",
        enabled: true,
        content:
          "Créer des citoyens engagés pour la protection de l'environnement, la réduction de l'empreinte environnementale et la lutte contre la pollution plastique.",
      },
      {
        id: "valeurs",
        title: "Valeurs",
        enabled: true,
        content: "Engagement, Solidarité, Protection, Transparence, Restauration",
      },
      {
        id: "objectifs",
        title: "Objectifs",
        enabled: true,
        content:
          "- RÉPARER : Collecte de déchets plastiques, plantation d'arbres\n- PRÉSERVER : Prévention des pollutions\n- PARTAGER : Sensibilisation environnementale",
      },
      {
        id: "activites",
        title: "Activités principales",
        enabled: true,
        content:
          "- Nettoyage de plages et collecte de déchets plastiques\n- Sensibilisation environnementale dans les écoles et communautés\n- Journée mondiale des océans\n- Recycl'Day\n- Plantation d'arbres\n- Activités communautaires\n- Formations BLUE Academy",
      },
      {
        id: "equipe",
        title: "Équipe dirigeante",
        enabled: true,
        content:
          "- Président : JESUS AKA\n- Vice-présidente : N'DRI\n- Secrétaire Général : JEAN M YEBOUE\n- Trésorière : ANAH TOURE",
      },
      {
        id: "recrutement",
        title: "Processus de recrutement",
        enabled: true,
        content:
          "1. Postuler via la page /recrutement du site (bénévolat, bureau, ambassadeur, stage, partenariat)\n2. Participer à au moins deux activités officielles\n3. Se procurer le T-shirt officiel BLUE (5 000 FCFA)\n4. Être intégré progressivement dans la communauté BLUE\n\nIl n'existe plus de groupes WhatsApp de recrutement par zone : tout passe par /recrutement.",
      },
      {
        id: "membre_actif",
        title: "Devenir membre actif",
        enabled: true,
        content:
          "Pour devenir membre actif de BLUE : participer à au moins 2 activités officielles ET se procurer le T-shirt officiel (5 000 FCFA). Les membres actifs ont accès GRATUIT à toutes les formations BLUE Academy.",
      },
      {
        id: "academy",
        title: "BLUE Academy",
        enabled: true,
        content:
          "Plateforme de formations en ligne de BLUE, accessible sur /academy (seules les formations publiées sont visibles).\nAccès : GRATUIT pour les membres actifs, payant pour les non-membres (le prix est indiqué sur chaque formation).\nCertificat délivré après chaque formation (seuil de réussite défini par formation) : certificat gratuit téléchargeable + certificat officiel signé par le Président (sur demande).",
      },
      {
        id: "faq",
        title: "Questions fréquentes",
        enabled: true,
        content: "",
        items: [
          {
            q: "Comment devenir bénévole ?",
            a: "Postulez via la page /recrutement : bénévolat, bureau, ambassadeur, stage ou partenariat.",
          },
          {
            q: "Les formations sont-elles payantes ?",
            a: "Elles sont gratuites pour les membres actifs. Pour les non-membres, le prix est indiqué sur la page de chaque formation.",
          },
        ],
      },
      { id: "infos_libres", title: "Infos libres", enabled: true, content: "" },
    ],
    chat: {
      bubbleEnabled: true,
      hiddenPaths: ["/academy/*/payer"],
      welcome:
        "Bonjour 👋 et bienvenue chez BLUE.\n\nJe suis MR BLUE, votre assistant et bibliothèque vivante de BLUE.\n\nAvant de poursuivre, j'aimerais apprendre à vous connaître afin de mieux vous accompagner.",
      welcomeBack:
        "Bon retour {prénom} ! 👋\n\nJe suis MR BLUE, votre assistant officiel BLUE.\nComment puis-je vous aider aujourd'hui ?",
      thanksMember:
        "Merci beaucoup {prénom} ! 🙏\n\nBienvenue parmi nous ! En tant que membre, je suis là pour vous accompagner avec toutes les informations dont vous avez besoin.\n\nComment puis-je vous aider aujourd'hui ?",
      thanksVisitor:
        "Merci beaucoup {prénom} ! 🙏\n\nJe suis ravi de vous accueillir ! Je vous guiderai pour rejoindre BLUE et découvrir nos actions.\n\nJe suis maintenant prêt à répondre à toutes vos questions sur BLUE, nos programmes, nos formations ou comment nous rejoindre.\n\nComment puis-je vous aider aujourd'hui ?",
      questions: {
        lastName: { ask: "Quel est votre nom de famille ?", placeholder: "Votre nom de famille..." },
        firstName: { ask: "Merci {reponse} ! Quel est votre prénom ?", placeholder: "Votre prénom..." },
        age: { ask: "Quel est votre âge ?", placeholder: "Votre âge..." },
        location: { ask: "Dans quelle ville ou commune habitez-vous ?", placeholder: "Votre ville / commune..." },
        job: { ask: "Quelle est votre profession ou fonction ?", placeholder: "Votre profession..." },
        isMember: { ask: "Êtes-vous déjà membre de BLUE ? (oui/non)", placeholder: "oui ou non..." },
        motivation: { ask: "Quelle est votre motivation aujourd'hui ?", placeholder: "Votre motivation..." },
      },
      suggestions: [
        "Comment devenir bénévole ?",
        "Quelles sont vos formations ?",
        "Quels sont vos projets ?",
        "Comment vous contacter ?",
      ],
      provider: "groq",
      models: { groq: "", google: "" },
      temperature: 0.7,
      maxTokens: 600,
      unavailableMessage:
        "MR BLUE est momentanément indisponible. Contactez-nous directement : blue@bluemakers.net",
    },
  },
};
