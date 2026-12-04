// Envoi de fichiers depuis les formulaires publics (candidature, paiement).
// Demande une « cible d'envoi » au serveur : si le pilote renvoie une URL
// signée (Supabase Storage), le fichier part directement dans le bucket
// privé — sans passer par la fonction Next.js (limite de 4,5 Mo évitée).
// Sinon (mode local) le fichier est joint au POST multipart comme avant.

/**
 * Envoie `file` pour le contexte ("recruitment" | "payment").
 * Renvoie { storagePath, name, size, mime } si l'envoi signé a eu lieu,
 * ou null si le mode est « direct » (envoi multipart classique à faire).
 */
export async function uploadPublicFile(context, file) {
	const res = await fetch("/api/upload-target", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ context, name: file.name, size: file.size, mime: file.type }),
	});
	const target = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(target.error || `Erreur ${res.status}`);
	if (target.mode !== "signed") return null;

	const put = await fetch(target.url, {
		method: target.method || "PUT",
		headers: { "Content-Type": file.type || "application/octet-stream" },
		body: file,
	});
	if (!put.ok) throw new Error("L'envoi du fichier vers le stockage a échoué. Réessayez.");
	return { storagePath: target.storagePath, name: file.name.slice(0, 200), size: file.size, mime: file.type };
}
