"use client";
import { useSiteSettings } from "@/components/SiteContentProvider";

// Formes disponibles pour le logo de marque.
const SHAPES = {
	circle: "rounded-full",
	rounded: "rounded-2xl",
	none: "rounded-none",
};

/**
 * Logo de marque affiché dans un cadre (cercle par défaut).
 * L'image remplit toujours le cadre (object-cover + zoom/recadrage issus des
 * réglages Webmaster → Identité) ; le fond du cadre est la couleur principale
 * — jamais de zones blanches, même avec une image transparente.
 *
 * Props : src, alt, size (px), shape ("circle"|"rounded"|"none"),
 * zoom (1 = remplit, >1 = recadrage), x/y (décalage en %), bg (couleur du cadre).
 */
export default function BrandLogo({
	src,
	alt = "Logo BLUE",
	size = 40,
	shape = "circle",
	zoom = 1,
	x = 0,
	y = 0,
	bg,
	className = "",
}) {
	return (
		<span
			className={`relative inline-flex shrink-0 overflow-hidden items-center justify-center ${SHAPES[shape] || SHAPES.circle} ${className}`}
			style={{
				width: size,
				height: size,
				backgroundColor: bg || "var(--color-primary)",
			}}
			aria-hidden={!alt}
		>
			{src ? (
				// eslint-disable-next-line @next/next/no-img-element
				<img
					src={src}
					alt={alt || ""}
					className="absolute inset-0 w-full h-full object-cover"
					style={{ transform: `translate(${x}%, ${y}%) scale(${zoom})` }}
					draggable={false}
				/>
			) : null}
		</span>
	);
}

/**
 * Logo du site (réglages Webmaster → Identité) : forme, zoom, recadrage et
 * fond automatiques. `variant` n'existe que pour lisibilité des tailles
 * appelées (« navbar », « footer », « login », « chat », « favicon »).
 */
export function SiteLogo({ size = 40, variant, className = "", alt }) {
	const identity = useSiteSettings().identity || {};
	return (
		<BrandLogo
			src={identity.logo}
			alt={alt ?? `Logo ${identity.name || "BLUE"}`}
			size={size}
			shape={identity.logoShape}
			zoom={identity.logoZoom ?? 1}
			x={identity.logoX ?? 0}
			y={identity.logoY ?? 0}
			bg={identity.logoBg}
			className={className}
			data-variant={variant}
		/>
	);
}
