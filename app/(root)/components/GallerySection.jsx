"use client";
import { motion } from "framer-motion";
import Image from "next/image";

import { useContent } from "@/components/SiteContentProvider";

export default function GallerySection() {
	const c = useContent("home.gallery");
	if (!c) return null;
	const images = c.images || [];
	// Piste suffisamment longue pour couvrir l'écran, rendue en double pour la boucle -50 %.
	const half = images.length >= 4 ? images : Array.from({ length: Math.ceil(6 / Math.max(images.length, 1)) }).flatMap(() => images);
	const duration = Math.max(half.length * 7, 20);

	return (
		<section className="py-16 md:py-20 bg-[var(--color-navy)] overflow-hidden">
			<div className="mx-auto max-w-7xl px-6 md:px-8 mb-10">
				<motion.h2
					className="text-white text-3xl md:text-4xl font-bold"
					initial={{ opacity: 0, y: 20 }}
					whileInView={{ opacity: 1, y: 0 }}
					viewport={{ once: true }}
					transition={{ duration: 0.6 }}>
					{c.title}
				</motion.h2>
				{c.subtitle && (
					<motion.p
						className="text-white/60 mt-2 text-sm md:text-base"
						initial={{ opacity: 0 }}
						whileInView={{ opacity: 1 }}
						viewport={{ once: true }}
						transition={{ delay: 0.2 }}>
						{c.subtitle}
					</motion.p>
				)}
			</div>
			<div className="overflow-hidden">
				<div
					className="gallery-marquee flex gap-4 md:gap-6 w-max"
					style={{ animationDuration: `${duration}s` }}>
					{[...half, ...half].map((img, i) => (
						<div
							key={`${img.url}-${i}`}
							className="relative shrink-0 w-72 md:w-96 aspect-[4/3] rounded-2xl overflow-hidden group">
						<Image
							src={img.url}
							alt={img.alt || ""}
							fill
							sizes="(max-width: 768px) 288px, 384px"
							className="object-cover group-hover:scale-105 transition-transform duration-700"
						/>
						{img.caption && (
							<span className="absolute bottom-0 inset-x-0 px-4 py-2 text-xs text-white bg-gradient-to-t from-black/60 to-transparent">
								{img.caption}
							</span>
						)}
						<div className="absolute inset-0 bg-gradient-to-t from-[var(--color-navy)]/50 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
						</div>
					))}
				</div>
			</div>
			<style>{`
				@keyframes gallery-marquee { from { transform: translateX(0); } to { transform: translateX(-50%); } }
				.gallery-marquee { animation-name: gallery-marquee; animation-timing-function: linear; animation-iteration-count: infinite; }
				.gallery-marquee:hover { animation-play-state: paused; }
				@media (prefers-reduced-motion: reduce) { .gallery-marquee { animation: none; } }
			`}</style>
		</section>
	);
}
