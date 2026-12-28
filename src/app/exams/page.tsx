import { Suspense } from "react";
import Link from "next/link";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default function ExamsPage() {
  return <Suspense fallback={<div className="page-wrap"><LoadingState label="Loading exams…" /></div>}><ExamsContent /></Suspense>;
}

async function ExamsContent() {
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
  if (!exams.length) return <div className="page-wrap"><PageIntro /><EmptyState title="No exams have been added yet" message="Past exams will appear here once the catalog is ready." /></div>;

  return (
    <div className="page-wrap">
      <PageIntro />
      <div className="catalog-grid catalog-grid-wide">{exams.map((exam) => <article className="catalog-card exam-card" key={exam.id}><span className="catalog-icon">▤</span><span className="catalog-card-copy"><strong>{exam.name}</strong><small>{[exam.month ? monthName(exam.month) : null, exam.year].filter(Boolean).join(" · ")}{exam.description ? ` · ${exam.description}` : ""}</small></span></article>)}</div>
    </div>
  );
}

function PageIntro() {
  return <div className="page-intro"><p className="eyebrow">PAST PAPERS</p><h1>Exams</h1><p className="welcome-copy">Browse available entrance exam papers by year.</p><Link className="text-link" href="/subjects">Explore by subject <span aria-hidden="true">↗</span></Link></div>;
}

function monthName(month: number) {
  return new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2020, month - 1, 1)));
}
