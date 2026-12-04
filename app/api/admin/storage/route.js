import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/apiAuth";
import { apiHandler } from "@/lib/apiHandler";
import { getStorageStatus, invalidateStorageCache } from "@/lib/storage/usage.server";
import { storageAdmin } from "@/lib/data";

// Espace Supabase (/admin/stockage, carte dashboard, bandeau global).
// GET → relevé mis en cache 10 min ; POST {action:"refresh"} → recalcul +
// enregistrement du relevé quotidien (usage_snapshots, au plus 1/jour).

export const dynamic = "force-dynamic";

export const GET = apiHandler(async () => {
	const unauthorized = await requireAdmin();
	if (unauthorized) return unauthorized;
	return NextResponse.json(await getStorageStatus());
});

export const POST = apiHandler(async () => {
	const unauthorized = await requireAdmin();
	if (unauthorized) return unauthorized;
	invalidateStorageCache();
	await storageAdmin.snapshot().catch(() => {});
	return NextResponse.json(await getStorageStatus({ force: true }));
});
