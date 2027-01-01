"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { UserMenu } from "@/components/auth/user-menu";
import { BrandMark } from "@/components/layout/brand-mark";
import { DesktopNavLinks } from "@/components/layout/nav-links";
import { LanguagePicker } from "@/components/layout/language-picker";
import { useLanguage } from "@/components/providers/language-provider";

export function HeaderContent() {
  const { t } = useLanguage();
  const pathname = usePathname() ?? "/";
  const searchParams = useSearchParams();

  const examMatch = pathname.match(/^\/subjects\/([^/]+)\/exam(?:\/|$)/);

  if (examMatch) {
    const slug = examMatch[1];
    const stream = searchParams.get("stream");
    const titleParam = searchParams.get("title")?.trim();
    const sourceParam = searchParams.get("source")?.trim();
    const backHref = stream
      ? `/subjects/${slug}/exams?stream=${encodeURIComponent(stream)}`
      : `/subjects/${slug}/exams`;
    const displayTitle =
      titleParam ||
      (sourceParam && sourceParam !== "__all__" ? sourceParam : "Exam");

    return (
      <div className="header-inner header-exam-inner">
        <Link href={backHref} className="exam-back-btn">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
          {t("Back")}
        </Link>
        <span className="exam-topbar-title header-exam-title">{displayTitle}</span>
        <LanguagePicker />
      </div>
    );
  }

  return (
    <div className="header-inner">
      <Link className="brand" href="/subjects" aria-label="EUEE Exam home">
        <BrandMark />
        <span>EUEE<span className="brand-light"> Exam</span></span>
      </Link>
      <DesktopNavLinks />
      <div className="header-actions">
        <UserMenu />
        <LanguagePicker />
      </div>
    </div>
  );
}
