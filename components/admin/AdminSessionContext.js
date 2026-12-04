"use client";
import { createContext, useContext } from "react";

export const AdminSessionContext = createContext(null);

/** Session de l'opérateur connecté : { name, department, email, expiresAt, dataDriver }. */
export const useAdminSession = () => useContext(AdminSessionContext);

export const ADMIN_NAV_ITEMS = [
  { href: "/admin/dashboard", label: "Tableau de bord", icon: "layout-dashboard" },
  { href: "/admin/contenu", label: "Contenu", icon: "pencil" },
  { href: "/admin/webmaster", label: "Webmaster", icon: "palette" },
  { href: "/admin/benevole-du-mois", label: "Bénévole du mois", icon: "star" },
  { href: "/admin/recrutement", label: "Recrutement", icon: "megaphone" },
  { href: "/admin/membres", label: "Membres", icon: "id-card" },
  { href: "/admin/formations", label: "Formations", icon: "graduation-cap" },
  { href: "/admin/mr-blue", label: "MR BLUE", icon: "bot" },
  { href: "/admin/medias", label: "Médias", icon: "image" },
  { href: "/admin/stockage", label: "Stockage", icon: "hard-drive" },
  { href: "/admin/journal", label: "Journal", icon: "scroll-text" },
];
