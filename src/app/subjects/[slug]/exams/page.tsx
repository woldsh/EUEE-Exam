import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type SubjectSummary = { id: string; name: string; slug: string; description: string | null };
type ExamSummary = { id: string; name: string; year: number; month: number | null; description: string | null };

export default function SubjectExamsPage({ params }: { params: Promise<{ slug: string }> }) {
  return <Suspense fallback={<div className="page-wrap"><LoadingState label="Loading subject exams…" /></div>}><SubjectExamsContent params={params} /></Suspense>;
}

async function SubjectExamsContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let subject: SubjectSummary | null = null;
  let exams: ExamSummary[] = [];
  let unavailable = false;

  try {
    const supabase = await createSupabaseServerClient();
    const subjectResult = await supabase
      .from("subjects")
      .select("id, name, slug, description")
      .eq("slug", slug)
      .maybeSingle();
    if (subjectResult.error) unavailable = true;
    else subject = subjectResult.data;

    if (subject && !unavailable) {
      const questionResult = await supabase
        .from("questions")
        .select("exam_id")
        .eq("subject_id", subject.id)
        .not("exam_id", "is", null);
      if (questionResult.error) unavailable = true;
      else {
        const examIds = [...new Set((questionResult.data ?? []).flatMap((row) => row.exam_id ? [row.exam_id] : []))];
        if (examIds.length) {
          const examResult = await supabase
            .from("exams")
            .select("id, name, year, month, description")
            .in("id", examIds)
            .order("year", { ascending: false })
            .order("month", { ascending: false });
          if (examResult.error) unavailable = true;
          else exams = examResult.data ?? [];
        }
      }
    }
  } catch {
    unavailable = true;
  }

  if (unavailable) return <div className="page-wrap"><ErrorState message="Exams for this subject are temporarily unavailable." /></div>;
  if (!subject) notFound();

  return (
    <div className="page-wrap">
      <div className="page-intro"><p className="eyebrow">SUBJECT</p><h1>{subject.name} exams</h1><p className="welcome-copy">Choose an available exam paper for this subject.</p><Link className="text-link" href={`/subjects/${subject.slug}/practice`}>Practice {subject.name} questions ↗</Link><br /><Link className="text-link" href="/subjects">← All subjects</Link></div>
      {exams.length ? (
        <div className="catalog-grid catalog-grid-wide">{exams.map((exam) => <article className="catalog-card exam-card" key={exam.id}><span className="catalog-icon">▤</span><span className="catalog-card-copy"><strong>{exam.name}</strong><small>{[exam.month ? monthName(exam.month) : null, exam.year].filter(Boolean).join(" · ")}{exam.description ? ` · ${exam.description}` : ""}</small></span></article>)}</div>
      ) : (
        <EmptyState title="No exams for this subject yet" message="Exam papers will appear here once they are connected to this subject’s questions." />
      )}
    </div>
  );
}

function monthName(month: number) {
  return new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2020, month - 1, 1)));
}
