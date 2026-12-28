import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { QuestionPractice } from "@/components/practice/question-practice";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ slug: string }> };

export default function SubjectPracticePage({ params }: Props) {
  return <Suspense fallback={<div className="page-wrap"><LoadingState label="Loading subject practice…" /></div>}><SubjectPracticeContent params={params} /></Suspense>;
}

async function SubjectPracticeContent({ params }: Props) {
  const { slug } = await params;
  let subject: { id: string; name: string; slug: string; description: string | null } | null = null;
  let questionTotal: number | null = null;
  let unavailable = false;
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error: subjectError } = await supabase
      .from("subjects")
      .select("id, name, slug, description")
      .eq("slug", slug)
      .maybeSingle();
    if (subjectError) unavailable = true;
    else subject = data;
    if (subject && !unavailable) {
      const { count, error: countError } = await supabase
        .from("questions")
        .select("id", { count: "exact", head: true })
        .eq("subject_id", subject.id);
      if (countError) unavailable = true;
      else questionTotal = count ?? 0;
    }
  } catch {
    unavailable = true;
  }

  if (unavailable) return <div className="page-wrap"><ErrorState message="Practice is temporarily unavailable. Please try again shortly." /></div>;
  if (!subject) notFound();
  if (!questionTotal) {
    return (
      <div className="page-wrap">
        <PracticeHeader subjectName={subject.name} />
        <EmptyState title="No questions available yet" message="Practice questions will appear here after they are added to this subject." />
      </div>
    );
  }

  return (
    <div className="page-wrap">
      <PracticeHeader subjectName={subject.name} />
      <QuestionPractice subjectSlug={subject.slug} subjectName={subject.name} questionTotal={questionTotal} />
    </div>
  );
}

function PracticeHeader({ subjectName }: { subjectName: string }) {
  return <div className="page-intro"><p className="eyebrow">QUESTION PRACTICE</p><h1>{subjectName}</h1><p className="welcome-copy">Work through randomized questions and learn from each answer.</p><Link className="text-link" href="/practice">← All practice subjects</Link></div>;
}
