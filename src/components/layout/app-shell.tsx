import { Suspense } from "react";
import Link from "next/link";
import { AuthGate } from "@/components/auth/auth-gate";
import { HeaderContent } from "@/components/layout/header-content";
import { MobileNavLinks } from "@/components/layout/nav-links";
import { ThemeToggle } from "@/components/layout/theme-toggle";

function HeaderFallback() {
  return (
    <div className="header-inner">
      <Link className="brand" href="/subjects" aria-label="EUEE Exam home">
        <span className="brand-mark">E</span>
        <span>EUEE<span className="brand-light"> Exam</span></span>
      </Link>
      <div className="header-actions">
        <ThemeToggle />
      </div>
    </div>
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
        <Suspense fallback={<HeaderFallback />}>
          <HeaderContent />
        </Suspense>
      </header>
      <main><AuthGate>{children}</AuthGate></main>
      <Suspense fallback={<MobileNavFallback />}>
        <MobileNavLinks />
      </Suspense>
    </div>
  );
}
