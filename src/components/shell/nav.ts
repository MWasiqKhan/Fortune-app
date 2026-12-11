import { BookOpen, CreditCard, House, ImageIcon, LayoutGrid, PenLine, ShieldCheck, type LucideIcon } from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; match: (path: string) => boolean };

/** Main menu (sidebar + mobile). Admin is added for admins only. */
export const NAV: NavItem[] = [
  { href: "/dashboard", label: "Home", icon: House, match: (p) => p === "/dashboard" },
  { href: "/books", label: "My books", icon: BookOpen, match: (p) => p.startsWith("/books") },
  { href: "/services", label: "Services", icon: LayoutGrid, match: (p) => p.startsWith("/services") },
  { href: "/illustrations", label: "Illustrations", icon: ImageIcon, match: (p) => p === "/illustrations" || /^\/books\/[^/]+\/illustrations/.test(p) },
  { href: "/editing", label: "Editing studio", icon: PenLine, match: (p) => p.startsWith("/editing") },
  { href: "/pricing", label: "Plans & credits", icon: CreditCard, match: (p) => p.startsWith("/pricing") },
];

export const ADMIN_NAV: NavItem = { href: "/admin", label: "Admin", icon: ShieldCheck, match: (p) => p.startsWith("/admin") };

/** Book-level pages use the collapsed sidebar (more room for the work). */
export const isBookPage = (path: string) => /^\/books\/(?!new(?:\/|$))[^/]+/.test(path);
