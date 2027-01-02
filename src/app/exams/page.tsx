import { Suspense } from "react";
import Link from "next/link";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getServerLocale } from "@/lib/language-server";
import { translate, type AppLocale } from "@/lib/language";

export default function ExamsPage() {
  return <Suspense fallback={<div className="page-wrap"><LoadingState label="Loading exams…" /></div>}><ExamsContent /></Suspense>;
}

async function ExamsContent() {
  const locale = await getServerLocale();
  let exams: { id: string; name: string; year: number; month: number | null; description: string | null }[] = [];
  let unavailable = false;
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("exams")
      .select("id, name, year, month, description")
      .order("year", { ascending: false })
      .order("month", { ascending: false });
    if (error) unavailable = true;
    else exams = data ?? [];
  } catch {
    unavailable = true;
  }

  if (unavailable) return <div className="page-wrap"><ErrorState message="Exams are temporarily unavailable. Please try again shortly." /></div>;
  if (!exams.length) return <div className="page-wrap"><PageIntro locale={locale} /><EmptyState title="No exams have been added yet" message="Past exams will appear here once the catalog is ready." /></div>;

  return (
    <div className="page-wrap">
      <PageIntro locale={locale} />
      <div className="catalog-grid catalog-grid-wide">{exams.map((exam) => <article className="catalog-card exam-card" key={exam.id}><span className="catalog-icon">▤</span><span className="catalog-card-copy"><strong>{exam.name}</strong><small>{[exam.month ? monthName(exam.month, locale) : null, exam.year].filter(Boolean).join(" · ")}{exam.description ? ` · ${exam.description}` : ""}</small></span></article>)}</div>
    </div>
  );
}

function PageIntro({ locale }: { locale: AppLocale }) {
  return (
    <div className="page-intro">
      <p className="eyebrow">{translate(locale, "PAST PAPERS")}</p>
      <h1>{translate(locale, "Exams")}</h1>
      <p className="welcome-copy">{translate(locale, "Browse available entrance exam papers by year.")}</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center" }}>
        <Link className="text-link" href="/subjects">{translate(locale, "Explore by subject")} <span aria-hidden="true">↗</span></Link>
        <Link className="text-link" href="/mock-exams">🏆 Live Mock Exams <span aria-hidden="true">↗</span></Link>
      </div>
    </div>
  );
}

function monthName(month: number, locale: AppLocale) {
  const localeTag = locale === "am" ? "am-ET" : locale === "om" ? "om-ET" : "en";
  return new Intl.DateTimeFormat(localeTag, { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2020, month - 1, 1)));
}
