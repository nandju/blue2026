// Client-side API facade for the BLUE platform.
// Same function names as the old localStorage-backed store, but every call
// now hits a real Next.js API route backed by Supabase — so admin, learners
// and MR BLUE all share the same data instead of each browser having its own.

async function request(url, options) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const err = new Error(body.error || `Erreur ${res.status}`);
    err.status = res.status;
    err.data = body;
    throw err;
  }
  if (res.status === 204) return null;
  return res.json();
}

const qs = (params = {}) => {
  const s = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "")).toString();
  return s ? `?${s}` : "";
};

// ─── Courses ───────────────────────────────────────────────────────────────

export const getCourses = () => request("/api/courses");
export const getCourse = (id) => request(`/api/courses/${id}`).catch(() => null);
export const addCourse = (course) => request("/api/courses", { method: "POST", body: JSON.stringify(course) });
export const updateCourse = (id, updates) =>
  request(`/api/courses/${id}`, { method: "PATCH", body: JSON.stringify(updates) });
export const deleteCourse = (id) => request(`/api/courses/${id}`, { method: "DELETE" });

// ─── Registrations ─────────────────────────────────────────────────────────

export const getRegistrations = () => request("/api/registrations");
export const addRegistration = (reg) => request("/api/registrations", { method: "POST", body: JSON.stringify(reg) });

// ─── Progress (kept local — per-device reading progress, not admin data) ───

const PROGRESS_KEY = "blue_progress";
const isBrowser = typeof window !== "undefined";

export const getCourseProgress = (courseId) => {
  if (!isBrowser) return 0;
  try {
    const p = JSON.parse(localStorage.getItem(PROGRESS_KEY) || "{}");
    return p[courseId] || 0;
  } catch {
    return 0;
  }
};
export const setProgress = (courseId, sectionIndex) => {
  if (!isBrowser) return;
  try {
    const p = JSON.parse(localStorage.getItem(PROGRESS_KEY) || "{}");
    p[courseId] = Math.max(p[courseId] || 0, sectionIndex);
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(p));
  } catch {}
};

// ─── Quiz Results ────────────────────────────────────────────────────────

export const addQuizResult = (result) => request("/api/quiz-results", { method: "POST", body: JSON.stringify(result) });
// Résultat de l'apprenant connecté (session cookie) — plus de ?email= public.
export const getCourseQuizResult = (courseId) =>
  request(`/api/quiz-results?courseId=${encodeURIComponent(courseId)}`).catch(() => null);

// ─── Session apprenant (membres BLUE & accès payants) ────────────────────

export const learnerLogin = (identifier, code) =>
  request("/api/learner/login", { method: "POST", body: JSON.stringify({ identifier, code }) });
export const learnerLogout = () => request("/api/learner/logout", { method: "POST" });
export const getLearnerMe = () => request("/api/learner/me").catch(() => null);
export const getCourseAccess = (courseId) => request(`/api/courses/${courseId}/access`).catch(() => null);

// ─── Paiement manuel (Mobile Money) ──────────────────────────────────────

export const getPaymentConfig = () => request("/api/payments/config");
export const submitPayment = async (formData) => {
  const res = await fetch("/api/payments", { method: "POST", body: formData, credentials: "include" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) { const err = new Error(body.error || `Erreur ${res.status}`); err.status = res.status; throw err; }
  return body;
};

// ─── Admin : formations (complètes, réponses du quiz incluses) ───────────

export const getAdminCourses = () => request("/api/admin/courses");

// Génération IA d'une formation depuis un PDF (multipart — pas de
// Content-Type JSON : le navigateur pose la boundary multipart).
// Génération de formation découpée en étapes (phase 7 — chaque étape est une
// requête séparée, relançable individuellement depuis l'interface).
export const generateCoursePlan = async (file, options = {}) => {
  const fd = new FormData();
  fd.append("file", file);
  for (const [k, v] of Object.entries(options)) fd.append(k, v);
  const res = await fetch("/api/admin/courses/generate", { method: "POST", body: fd, credentials: "include" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body.error || `Erreur ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return body;
};
export const generateCourseStep = (payload) =>
  request("/api/admin/courses/generate", { method: "POST", body: JSON.stringify(payload) });

// Boutons IA de l'éditeur : { action: "section"|"quiz"|"questions", index, count }
export const courseAiAction = (id, payload) =>
  request(`/api/admin/courses/${id}/ai`, { method: "POST", body: JSON.stringify(payload) });

// Progression de l'apprenant connecté (serveur).
export const getLearnerProgress = (courseId) =>
  request(`/api/learner/progress?courseId=${encodeURIComponent(courseId)}`).catch(() => ({ modulesRead: [] }));
export const markModuleRead = (courseId, moduleIndex) =>
  request("/api/learner/progress", { method: "POST", body: JSON.stringify({ courseId, moduleIndex }) }).catch(() => null);

// ─── Admin : membres ──────────────────────────────────────────────────────

export const getMembers = (filters) => request(`/api/admin/members${qs(filters)}`);
export const getMember = (id) => request(`/api/admin/members/${id}`);
export const createMember = (data) => request("/api/admin/members", { method: "POST", body: JSON.stringify(data) });
export const updateMember = (id, patch) => request(`/api/admin/members/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
export const deleteMember = (id) => request(`/api/admin/members/${id}`, { method: "DELETE" });
export const memberAccessAction = (id, action) =>
  request(`/api/admin/members/${id}/access-code`, { method: "POST", body: JSON.stringify({ action }) });
export const membersBulk = (body) => request("/api/admin/members/bulk", { method: "POST", body: JSON.stringify(body) });
export const memberDraftFromSubmission = (sid) => request(`/api/admin/members/from-submission?sid=${encodeURIComponent(sid)}`);
export const membersExportUrl = (filters) => `/api/admin/members/export${qs(filters)}`;

// ─── Admin : paiements ────────────────────────────────────────────────────

export const getPayments = (filters) => request(`/api/admin/payments${qs(filters)}`);
export const decidePayment = (id, action, reason) =>
  request(`/api/admin/payments/${id}/decide`, { method: "POST", body: JSON.stringify({ action, reason }) });
export const paymentsExportUrl = (filters) => `/api/admin/payments/export${qs(filters)}`;
export const paymentScreenshotUrl = (name) => `/api/admin/payments/screenshot/${encodeURIComponent(name)}`;

// ─── Certificate Requests ────────────────────────────────────────────────

export const getCertificateRequests = () => request("/api/certificate-requests");
export const addCertificateRequest = (req) =>
  request("/api/certificate-requests", { method: "POST", body: JSON.stringify(req) });
export const updateCertificateRequest = (id, updates) =>
  request(`/api/certificate-requests/${id}`, { method: "PATCH", body: JSON.stringify(updates) });

// ─── Volunteer of the Month ─────────────────────────────────────────────

export const getVolunteer = () => request("/api/volunteer");
// Admin — bénévoles du mois
export const listVolunteers = () => request("/api/admin/volunteers");
export const createVolunteer = (v) => request("/api/admin/volunteers", { method: "POST", body: JSON.stringify(v) });
export const updateVolunteer = (id, patch) => request(`/api/admin/volunteers/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
export const deleteVolunteer = (id) => request(`/api/admin/volunteers/${id}`, { method: "DELETE" });
export const duplicateVolunteer = (id) => request(`/api/admin/volunteers/${id}/duplicate`, { method: "POST" });
export const republishVolunteerNotify = (id) => request(`/api/admin/volunteers/${id}/republish`, { method: "POST" });

// ─── Admin Auth ──────────────────────────────────────────────────────────

/** Connexion nominative : { name, department, departmentOther, email, password }. Lève une erreur en cas d'échec. */
export const adminLogin = (credentials) =>
  request("/api/auth/login", { method: "POST", body: JSON.stringify(credentials) });
export const adminLogout = () => request("/api/auth/logout", { method: "POST" });
export const getAdminSession = () => request("/api/auth/me");
export const isAdminAuthenticated = () =>
  request("/api/auth/me")
    .then(() => true)
    .catch(() => false);
export const getLoginDepartments = () => request("/api/auth/departments");

// ─── Admin : réglages ────────────────────────────────────────────────────

export const getDepartmentsSetting = () => request("/api/admin/settings/departments");
export const saveDepartmentsSetting = (departments) =>
  request("/api/admin/settings/departments", { method: "PUT", body: JSON.stringify({ departments }) });
export const getAdminSettings = () => request("/api/admin/settings");
export const saveSiteSetting = (key, value) =>
  request("/api/admin/settings", { method: "PUT", body: JSON.stringify({ key, value }) });

// ─── Sécurité du compte admin ────────────────────────────────────────────

export const getAdminAccount = () => request("/api/admin/account");
export const adminAccountAction = (body) =>
  request("/api/admin/account", { method: "POST", body: JSON.stringify(body) });

// ─── Admin : contenu du site ─────────────────────────────────────────────

export const getAdminContent = () => request("/api/admin/content");
/** value=null → rétablit la section par défaut. */
export const saveContentSection = (page, section, value) =>
  request("/api/admin/content", { method: "PUT", body: JSON.stringify({ page, section, value }) });

// ─── Admin : projets / actions ───────────────────────────────────────────

export const getAdminProjects = () => request("/api/admin/projects");
export const createProject = (data) =>
  request("/api/admin/projects", { method: "POST", body: JSON.stringify(data) });
export const updateProject = (id, patch) =>
  request(`/api/admin/projects/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) });
export const deleteProject = (id) =>
  request(`/api/admin/projects/${encodeURIComponent(id)}`, { method: "DELETE" });
export const saveProjectsOrder = (order) =>
  request("/api/admin/projects", { method: "PUT", body: JSON.stringify({ order }) });

// ─── Projets (public) ────────────────────────────────────────────────────

export const getProjects = () => request("/api/projects");
export const getProjectBySlug = (slug) => request(`/api/projects/${encodeURIComponent(slug)}`);

// ─── Recrutement (public) ────────────────────────────────────────────────

export const getRecruitments = () => request("/api/recruitment");
export const getRecruitment = (slug) => request(`/api/recruitment/${encodeURIComponent(slug)}`);
// Envoi multipart (réponses JSON + fichiers) — pas de Content-Type JSON.
export async function submitApplication(slug, formData) {
  const res = await fetch(`/api/recruitment/${encodeURIComponent(slug)}/apply`, {
    method: "POST",
    credentials: "include",
    body: formData,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body.error || `Erreur ${res.status}`);
    err.status = res.status;
    err.data = body;
    throw err;
  }
  return body;
}

// ─── Admin : recrutement ─────────────────────────────────────────────────

export const getAdminRecruitments = () => request("/api/admin/recruitment");
export const getAdminRecruitment = (id) => request(`/api/admin/recruitment/${id}`);
export const createRecruitment = (data) =>
  request("/api/admin/recruitment", { method: "POST", body: JSON.stringify(data) });
export const updateRecruitment = (id, patch) =>
  request(`/api/admin/recruitment/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
export const deleteRecruitment = (id) =>
  request(`/api/admin/recruitment/${id}`, { method: "DELETE" });
export const duplicateRecruitment = (id) =>
  request(`/api/admin/recruitment/${id}/duplicate`, { method: "POST" });
export const closeRecruitment = (id) =>
  request(`/api/admin/recruitment/${id}/close`, { method: "POST", body: JSON.stringify({ action: "close" }) });
export const reopenRecruitment = (id, applyUntil) =>
  request(`/api/admin/recruitment/${id}/close`, { method: "POST", body: JSON.stringify({ action: "reopen", applyUntil }) });

export const getSubmissions = (formId, filters) =>
  request(`/api/admin/recruitment/${formId}/submissions${qs(filters)}`);
export const getSubmission = (sid) => request(`/api/admin/recruitment/submissions/${sid}`);
export const updateSubmission = (sid, patch) =>
  request(`/api/admin/recruitment/submissions/${sid}`, { method: "PATCH", body: JSON.stringify(patch) });
export const deleteSubmission = (sid) =>
  request(`/api/admin/recruitment/submissions/${sid}`, { method: "DELETE" });
export const bulkSubmissionStatus = (formId, ids, status) =>
  request(`/api/admin/recruitment/${formId}/submissions`, { method: "POST", body: JSON.stringify({ ids, status }) });
export const submissionsExportUrl = (formId, filters) =>
  `/api/admin/recruitment/${formId}/export${qs(filters)}`;

// ─── Admin : médiathèque ─────────────────────────────────────────────────

export const getMediaList = (filters) => request(`/api/admin/media${qs(filters)}`);
export const deleteMedia = (id, force = false) =>
  request(`/api/admin/media/${id}${force ? "?force=1" : ""}`, { method: "DELETE" });
export const getMediaUsages = (id) => request(`/api/admin/media/${id}/usages`);

// ─── Admin : journal ─────────────────────────────────────────────────────

export const getLoginLogs = (filters) => request(`/api/admin/logs/logins${qs(filters)}`);
export const getActivityLogs = (filters) => request(`/api/admin/logs/activities${qs(filters)}`);
export const getLogFacets = () => request("/api/admin/logs/facets");
export const logExportUrl = (type, filters) => `/api/admin/logs/export${qs({ type, ...filters })}`;

// ─── Chat Users (MR BLUE Chatbot) ────────────────────────────────────────

export const getChatUsers = () => request("/api/chat-users");
export const getChatUserBySession = (sessionId) => request(`/api/chat-users?sessionId=${encodeURIComponent(sessionId)}`);
export const addChatUser = async (userData) => {
  const user = await request("/api/chat-users", { method: "POST", body: JSON.stringify(userData) });
  return user.id;
};
export const getChatMessages = (userId) => request(`/api/chat-users/${userId}/messages`);
export const addChatMessage = (userId, userMessage, aiResponse, sessionId) =>
  request(`/api/chat-users/${userId}/messages`, { method: "POST", body: JSON.stringify({ userMessage, aiResponse, sessionId }) });
export const getChatStats = () => request("/api/chat-stats");
export const deleteChatUser = (userId) => request(`/api/chat-users/${userId}`, { method: "DELETE" });
export const chatProfilesExportUrl = () => "/api/admin/chat-users/export";
export const chatConversationExportUrl = (userId) => `/api/admin/chat-users/${userId}/export`;
export const getMrblueContext = (value) =>
  request("/api/admin/mrblue/context", { method: "POST", body: JSON.stringify({ value }) });
export const memberDraftFromChat = (chatUserId) =>
  request(`/api/admin/members/from-chat?chatUser=${encodeURIComponent(chatUserId)}`);

// ─── Stats ───────────────────────────────────────────────────────────────

export const getStats = () => request("/api/stats");
