// Interface commune aux pilotes de données. Chaque pilote (local, supabase)
// doit exposer exactement ces domaines et ces méthodes, avec les mêmes
// formats de retour. Le pilote supabase (squelette) est généré à partir de
// cette liste ; un test au démarrage en dev vérifie que le pilote local la
// respecte (voir lib/data/index.js).

export const DOMAIN_METHODS = {
  // Contenus éditables du site : { [clé]: { value, isDefault, updatedAt, updatedBy } }
  content: ["getAll", "get", "set", "reset"],
  // Réglages (départements, polices, couleurs…) : même format que content
  settings: ["getAll", "get", "set", "reset"],
  projects: ["list", "get", "create", "update", "remove"],
  media: [
    "list", "get", "getByUrl", "create", "remove",
    "saveFile", "deleteFile", "overwriteFile", "openFile", "findUsages",
    "createUploadTarget", "completeSignedUpload",
  ],
  volunteers: ["getCurrent", "list", "get", "create", "update", "remove"],
  recruitment: [
    "list", "get", "getBySlug", "create", "update", "remove", "duplicate",
    "listSubmissions", "getSubmission", "countSubmissions", "findDuplicate",
    "addSubmission", "updateSubmission", "removeSubmission",
    "recordClick", "clickCounts", "saveSubmissionFile",
    "createFileTarget", "commitFile",
  ],
  members: [
    "list", "get", "getByIdentifier", "getByPhone", "create", "update", "remove",
    "regenerateAccessCode", "setAccessDisabled", "verifyAccessCode",
    "listAccess", "grantAccess", "importRows", "count", "activeSuggestion",
  ],
  courses: ["list", "listPublished", "get", "create", "update", "remove", "incrementEnrolled", "count"],
  // Progression des apprenants connectés (modules lus), par compte.
  progress: ["getForLearner", "listForLearner", "markRead", "reset", "removeForCourse"],
  registrations: ["list", "add", "isRegistered", "count"],
  quizResults: [
    "add", "getLatest", "getLatestPassed",
    "getLatestForLearner", "getLatestPassedForLearner", "listByLearner",
  ],
  certificates: ["list", "get", "add", "update", "countByStatus", "listByLearner"],
  payments: [
    "list", "get", "create", "validate", "reject", "countPending", "saveScreenshot",
    "createScreenshotTarget", "commitScreenshot",
  ],
  chat: ["listUsers", "getUser", "getUserBySession", "addUser", "listMessages", "addMessage", "removeUser", "stats"],
  adminLog: ["addLogin", "getLogin", "closeLogin", "listLogins", "addActivity", "listActivities", "facets", "purgeLogins"],
  adminAccount: ["verify"],
  // Identifiants du compte admin unique (table admin_credentials en
  // supabase, data/admin-credentials.json en local). Priorité sur les
  // variables d'environnement ADMIN_EMAIL / ADMIN_PASSWORD_HASH.
  adminCredentials: ["get", "set"],
  // Limiteur de débit partagé : check(key, max, windowSeconds, inc) →
  // { over, retryAfter } (inc=1 enregistre, 0 lit sans compter) ; reset(key)
  // remet le compteur à zéro. En mémoire en local, table rate_limits en supabase.
  rateLimit: ["check", "reset"],
  // Espace occupé et nettoyage (/admin/stockage). usage() →
  // { dbBytes, dbQuotaBytes, fileBytes, fileQuotaBytes, tables, buckets }.
  storageAdmin: ["usage", "snapshot", "listSnapshots", "listFiles", "removeFiles"],
};
