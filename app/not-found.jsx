"use client";
import React from "react";
import Link from "next/link";

export default function NotFound() {
	return (
		<div className="relative min-h-screen flex items-center justify-center overflow-hidden bg-[#f4f9fd] px-4 py-16">
			{/* Filigrane géant en arrière-plan */}
			<span
				aria-hidden="true"
				className="pointer-events-none select-none absolute inset-0 flex items-center justify-center font-black tracking-tighter text-[clamp(14rem,42vw,34rem)] leading-none text-[var(--color-primary)]/5">
				404
			</span>

			{/* 4 · 0 · 4 : le zéro devient le médaillon central */}
			<div className="relative flex items-stretch justify-center w-full max-w-4xl">
				<span className="self-center font-black leading-none text-[clamp(6rem,22vw,17rem)] text-[var(--color-navy)] select-none">
					4
				</span>

				<div className="relative flex flex-col items-center justify-center self-center w-[clamp(10rem,26vw,20rem)] aspect-[3/4] rounded-[50%] bg-[var(--color-secondary)] px-[6%] text-center shadow-[0_24px_60px_-20px_rgba(7,58,99,0.45)]">
					<h1 className="text-[clamp(1.1rem,2.6vw,1.9rem)] font-extrabold text-[var(--color-navy)] leading-tight">
						oups,
					</h1>
					<p className="mt-[4%] text-[clamp(0.7rem,1.4vw,0.95rem)] font-medium text-[var(--color-navy)]/80 max-w-[85%]">
						cette page est introuvable ou a été déplacée.
					</p>
					<div className="mt-[8%] flex flex-col items-center gap-2 w-full">
						<Link
							href="/"
							className="rounded-full bg-[var(--color-navy)] px-7 py-2.5 text-[clamp(0.75rem,1.4vw,0.9rem)] font-semibold text-white shadow-md hover:bg-[var(--color-dark)] transition-colors">
							Accueil
						</Link>
						<button
							onClick={() => window.history.back()}
							className="rounded-full bg-[var(--color-navy)]/15 px-7 py-2 text-[clamp(0.7rem,1.3vw,0.85rem)] font-semibold text-[var(--color-navy)] hover:bg-[var(--color-navy)]/25 transition-colors">
							Retour
						</button>
					</div>
				</div>

				<span className="self-center font-black leading-none text-[clamp(6rem,22vw,17rem)] text-[var(--color-navy)] select-none">
					4
				</span>
			</div>
		</div>
	);
}
