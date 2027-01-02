"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTelegramAuth } from "@/components/auth/telegram-auth-provider";
import { useLanguage } from "@/components/providers/language-provider";

const desktopLinks = [
  { label: "Home", href: "/", match: (path: string) => path === "/" },
  {
    label: "Streams",
    href: "/subjects",
    match: (path: string) => path.startsWith("/subjects") || path.startsWith("/streams"),
  },
  { label: "Exams", href: "/exams", match: (path: string) => path === "/exams" },
  { label: "Live Mock", href: "/mock-exams", match: (path: string) => path.startsWith("/mock-exams") },
  { label: "Practice", href: "/practice", match: (path: string) => path === "/practice" },
  { label: "Profile", href: "/profile", match: (path: string) => path.startsWith("/profile") },
];

const mobileLinks = [
  {
    label: "Streams",
    href: "/subjects",
    match: (path: string) => path === "/" || path.startsWith("/subjects") || path.startsWith("/streams"),
    icon: "book" as const,
  },
  { label: "Exams", href: "/exams", match: (path: string) => path === "/exams", icon: "doc" as const },
  { label: "Practice", href: "/practice", match: (path: string) => path === "/practice", icon: "pen" as const },
  { label: "Profile", href: "/profile", match: (path: string) => path.startsWith("/profile"), icon: "user" as const },
];

function NavIcon({ kind }: { kind: "book" | "doc" | "pen" | "user" | "admin" }) {
  if (kind === "book") {
    return (
      <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H12v17H4.5A2.5 2.5 0 0 0 2 22V5.5Z" />
        <path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H12v17h7.5a2.5 2.5 0 0 1 2.5 2V5.5Z" />
      </svg>
    );
  }
  if (kind === "doc") {
    return (
      <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
        <path d="M14 2v6h6M8 13h8M8 17h5" />
      </svg>
    );
  }
  if (kind === "pen") {
    return (
      <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
      </svg>
    );
  }
  if (kind === "user") {
    return (
      <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="8" r="4" />
        <path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1.02 1.42 1.09H21a2 2 0 1 1 0 4h-.09c-.65.07-1.16.49-1.51 1Z" />
    </svg>
  );
}

export function DesktopNavLinks() {
  const pathname = usePathname() ?? "/";
  const { status, user } = useTelegramAuth();
  const { t } = useLanguage();
  const isAdmin = status === "authenticated" && user.isAdmin;

  return (
    <nav className="desktop-nav" aria-label="Main navigation">
      {desktopLinks.map((item) => (
        <Link key={item.label} href={item.href} className={item.match(pathname) ? "nav-link active" : "nav-link"}>
          {t(item.label)}
        </Link>
      ))}
      {isAdmin ? (
        <Link href="/admin" className={pathname.startsWith("/admin") ? "nav-link active" : "nav-link"}>
          {t("Admin")}
        </Link>
      ) : null}
    </nav>
  );
}

export function MobileNavLinks() {
  const pathname = usePathname() ?? "/";
  const { status, user } = useTelegramAuth();
  const { t } = useLanguage();
  const isAdmin = status === "authenticated" && user.isAdmin;

  // Hide bottom navigation during active exam/practice sessions so questions & options are fully visible.
  const isExamRunner = /^\/subjects\/[^/]+\/(exam|practice)(?:\/|$)/.test(pathname);
  if (isExamRunner) return null;

  return (
    <nav className="mobile-nav" aria-label="Mobile navigation">
      {mobileLinks.map((item) => {
        const active = item.match(pathname);
        return (
          <Link key={item.label} href={item.href} className={active ? "mobile-link active" : "mobile-link"}>
            <span className="mobile-icon-pill">
              <NavIcon kind={item.icon} />
            </span>
            <span className="mobile-label">{t(item.label)}</span>
          </Link>
        );
      })}
      {isAdmin ? (
        <Link href="/admin" className={pathname.startsWith("/admin") ? "mobile-link active" : "mobile-link"}>
          <span className="mobile-icon-pill">
            <NavIcon kind="admin" />
          </span>
          <span className="mobile-label">{t("Admin")}</span>
        </Link>
      ) : null}
    </nav>
  );
}
