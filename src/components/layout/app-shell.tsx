import { Suspense } from "react";
import Link from "next/link";
import { AuthGate } from "@/components/auth/auth-gate";
import { BrandMark } from "@/components/layout/brand-mark";
import { HeaderContent } from "@/components/layout/header-content";
import { LanguagePicker } from "@/components/layout/language-picker";
import { MobileNavLinks } from "@/components/layout/nav-links";
import { LanguageProvider } from "@/components/providers/language-provider";
import { getServerLocale } from "@/lib/language-server";

function HeaderFallback() {
  return (
    <div className="header-inner">
      <Link className="brand" href="/subjects" aria-label="EUEE Exam home">
        <BrandMark />
        <span>EUEE<span className="brand-light"> Exam</span></span>
      </Link>
      <div className="header-actions">
        <LanguagePicker />
      </div>
    </div>
  );
}

function MobileNavFallback() {
  return (
    <nav className="mobile-nav" aria-label="Main navigation">
      <Link href="/subjects" className="mobile-link"><span className="mobile-label">Streams</span></Link>
      <Link href="/exams" className="mobile-link"><span className="mobile-label">Exams</span></Link>
      <Link href="/practice" className="mobile-link"><span className="mobile-label">Practice</span></Link>
      <Link href="/profile" className="mobile-link"><span className="mobile-label">Profile</span></Link>
    </nav>
  );
}

export async function AppShell({ children }: { children: React.ReactNode }) {
  const locale = await getServerLocale();

  return (
    <LanguageProvider initialLocale={locale}>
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
    </LanguageProvider>
  );
}
