import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { QuestionPractice } from "@/components/practice/question-practice";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { getStreamDefinition, isStreamSlug } from "@/lib/streams";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ stream?: string }>;
};

export default function SubjectPracticePage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<div className="page-wrap"><LoadingState label="Loading course practice…" /></div>}>
      <SubjectPracticeContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function SubjectPracticeContent({ params, searchParams }: Props) {
  const { slug } = await params;
  const { stream: streamParam } = await searchParams;
  const streamDef = streamParam && isStreamSlug(streamParam) ? getStreamDefinition(streamParam) : null;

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

  const backHref = streamDef
    ? `/subjects/${subject.slug}?stream=${streamDef.slug}`
    : `/subjects/${subject.slug}`;
  const backLabel = `← Back to ${subject.name}`;

  if (!questionTotal) {
    return (
      <div className="page-wrap">
        <PracticeHeader subjectName={subject.name} subjectSlug={subject.slug} backHref={backHref} backLabel={backLabel} />
        <EmptyState title="No questions available yet" message="Practice questions will appear here after an admin uploads JSON questions for this course." />
      </div>
    );
  }

  return (
    <div className="page-wrap">
      <PracticeHeader subjectName={subject.name} subjectSlug={subject.slug} backHref={backHref} backLabel={backLabel} />
      <QuestionPractice subjectSlug={subject.slug} subjectName={subject.name} questionTotal={questionTotal} />
    </div>
  );
}

function PracticeHeader({
  subjectName,
  subjectSlug,
  backHref,
  backLabel,
}: {
  subjectName: string;
  subjectSlug: string;
  backHref: string;
  backLabel: string;
}) {
  return (
    <div className="page-intro">
      <p className="eyebrow">MODEL EXAM</p>
      <h1>{subjectName}</h1>
      <p className="welcome-copy">Work through randomized model exam questions and learn from each answer.</p>
      <div className="practice-header-links">
        <Link className="text-link" href={backHref}>{backLabel}</Link>
        <Link className="text-link" href={`/subjects/${subjectSlug}/exams`}>EUEE by year ↗</Link>
      </div>
    </div>
  );
}
