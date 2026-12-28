import Link from "next/link";
import { AdminNavLinks } from "@/components/admin/admin-nav-links";
import { AuthGate } from "@/components/auth/auth-gate";
import { UserMenu } from "@/components/auth/user-menu";
import { ThemeToggle } from "@/components/layout/theme-toggle";

const navigation = [
  { label: "Home", href: "/", icon: "⌂" },
  { label: "Subjects", href: "/subjects", icon: "▦" },
  { label: "Exams", href: "/exams", icon: "▤" },
  { label: "Practice", href: "/practice", icon: "✎" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="site-header">
        <div className="header-inner">
          <Link className="brand" href="/" aria-label="EUEE Prep home">
            <span className="brand-mark">E</span>
            <span>EUEE<span className="brand-light"> Prep</span></span>
          </Link>
          <nav className="desktop-nav" aria-label="Main navigation">
            {navigation.map((item, index) => (
              item.href ? (
                <Link key={item.label} href={item.href} className={index === 0 ? "nav-link active" : "nav-link"}>{item.label}</Link>
              ) : (
                <span key={item.label} className="nav-link nav-disabled" aria-disabled="true" title="Coming soon">{item.label}</span>
              )
            ))}
            <AdminNavLinks variant="desktop" />
          </nav>
          <div className="header-actions">
            <UserMenu />
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main><AuthGate>{children}</AuthGate></main>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        {navigation.map((item, index) => (
          item.href ? (
            <Link key={item.label} href={item.href} className={index === 0 ? "mobile-link active" : "mobile-link"}>
              <span aria-hidden="true">{item.icon}</span>{item.label}
            </Link>
          ) : (
            <span key={item.label} className="mobile-link nav-disabled" aria-disabled="true" title="Coming soon">
              <span aria-hidden="true">{item.icon}</span>{item.label}
            </span>
          )
        ))}
        <AdminNavLinks variant="mobile" />
      </nav>
    </div>
  );
}
