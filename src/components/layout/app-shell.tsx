import { Suspense } from "react";
import Link from "next/link";
import { AuthGate } from "@/components/auth/auth-gate";
import { UserMenu } from "@/components/auth/user-menu";
import { DesktopNavLinks, MobileNavLinks } from "@/components/layout/nav-links";
import { ThemeToggle } from "@/components/layout/theme-toggle";

function DesktopNavFallback() {
  return (
    <nav className="desktop-nav" aria-label="Main navigation">
      <Link href="/" className="nav-link">Home</Link>
      <Link href="/subjects" className="nav-link">Streams</Link>
      <Link href="/exams" className="nav-link">Exams</Link>
      <Link href="/practice" className="nav-link">Practice</Link>
      <Link href="/profile" className="nav-link">Profile</Link>
    </nav>
  );
}

function MobileNavFallback() {
  return (
    <nav className="mobile-nav" aria-label="Mobile navigation">
      <Link href="/subjects" className="mobile-link"><span className="mobile-label">Streams</span></Link>
      <Link href="/exams" className="mobile-link"><span className="mobile-label">Exams</span></Link>
      <Link href="/practice" className="mobile-link"><span className="mobile-label">Practice</span></Link>
      <Link href="/profile" className="mobile-link"><span className="mobile-label">Profile</span></Link>
    </nav>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="site-header">
        <div className="header-inner">
          <Link className="brand" href="/subjects" aria-label="EUEE Exam home">
            <span className="brand-mark">E</span>
            <span>EUEE<span className="brand-light"> Exam</span></span>
          </Link>
          <Suspense fallback={<DesktopNavFallback />}>
            <DesktopNavLinks />
          </Suspense>
          <div className="header-actions">
            <UserMenu />
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main><AuthGate>{children}</AuthGate></main>
      <Suspense fallback={<MobileNavFallback />}>
        <MobileNavLinks />
      </Suspense>
    </div>
  );
}
