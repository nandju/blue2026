// Modèle partagé « MR BLUE » (client + serveur) : clés et ordre fixes des
// questions d'accueil, correspondance des pages où la bulle est masquée et
// interpolation des textes. Ne jamais importer de module serveur ici.

// Ordre et clés FIXES des questions d'accueil : ne jamais renommer ni
// réordonner, sinon les profils enregistrés deviennent incohérents.
export const ONBOARDING_KEYS = ["lastName", "firstName", "age", "location", "job", "isMember", "motivation"];

export const ONBOARDING_LABELS = {
  lastName: "Nom",
  firstName: "Prénom",
  age: "Âge",
  location: "Localité",
  job: "Profession",
  isMember: "Membre",
  motivation: "Motivation",
};

// Blocs de connaissances dans l'ordre par défaut (ids stables pour
// « Rétablir par défaut » d'un bloc précis).
export const KNOWLEDGE_BLOCK_IDS = [
  "organisation",
  "mission",
  "valeurs",
  "objectifs",
  "activites",
  "equipe",
  "recrutement",
  "membre_actif",
  "academy",
  "faq",
  "infos_libres",
];

/** Interpolation simple : {prénom}, {nom}, {reponse} dans les textes du chat. */
export function fillTemplate(text = "", { firstName, lastName, answer } = {}) {
  return String(text)
    .replaceAll("{prénom}", firstName || "")
    .replaceAll("{prenom}", firstName || "")
    .replaceAll("{nom}", lastName || "")
    .replaceAll("{reponse}", answer || "")
    .replaceAll("{réponse}", answer || "");
}

/**
 * Correspondance d'un chemin contre des motifs avec joker :
 *   "/academy/*\/payer" masque /academy/<id>/payer ; "*" = un segment, "**" = le reste.
 * Une entrée sans joker est un préfixe exact ("/contact" masque aussi /contact/xxx).
 */
export function pathMatches(patterns = [], pathname = "") {
  const path = String(pathname || "");
  return (patterns || []).some((raw) => {
    const p = String(raw || "").trim();
    if (!p) return false;
    if (!p.includes("*")) return path === p || path.startsWith(p.endsWith("/") ? p : `${p}/`);
    const re = new RegExp(
      `^${p
        .split("**")
        .map((part) =>
          part
            .split("*")
            .map((seg) => seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
            .join("[^/]+")
        )
        .join(".*")}$`
    );
    return re.test(path);
  });
}
