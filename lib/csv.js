// Helpers CSV partagés (BOM UTF-8 + séparateur « ; » pour Excel francophone).

const csvCell = (v) => {
	let s = typeof v === "object" && v !== null ? JSON.stringify(v) : String(v ?? "");
	if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
	return `"${s.replace(/"/g, '""')}"`;
};

export const toCsv = (header, rows) =>
	"﻿" + [header, ...rows].map((r) => r.map(csvCell).join(";")).join("\r\n");

export const csvResponse = (header, rows, filename) =>
	new Response(toCsv(header, rows), {
		headers: {
			"Content-Type": "text/csv; charset=utf-8",
			"Content-Disposition": `attachment; filename="${filename}"`,
			"Cache-Control": "no-store",
		},
	});
