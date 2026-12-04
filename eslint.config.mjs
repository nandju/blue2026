import { FlatCompat } from "@eslint/eslintrc";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

// Configuration ESLint 9 (format « flat »). Reprend la config Next.js
// (core-web-vitals) via FlatCompat — remplace l'ancien .eslintrc.json.

const compat = new FlatCompat({
	baseDirectory: dirname(fileURLToPath(import.meta.url)),
});

const config = [
	{
		ignores: [
			".next/**",
			"node_modules/**",
			"out/**",
			"public/**",
			"docs/**",
			"data/**",
			"next-sitemap.config.js",
		],
	},
	...compat.extends("next/core-web-vitals"),
	{
		rules: {
			// Le contenu français contient beaucoup d'apostrophes — non bloquant.
			"react/no-unescaped-entities": "off",
			// Les messages d'aide contiennent des guillemets « » — non bloquant.
			"@next/next/no-img-element": "warn",
			"jsx-a11y/alt-text": "warn",
		},
	},
];

export default config;
