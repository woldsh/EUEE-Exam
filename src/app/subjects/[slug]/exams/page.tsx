import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ExamYearPicker } from "@/components/exams/exam-year-picker";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { loadCourseExamGroups } from "@/lib/exam-groups-server";
import { isStreamSlug } from "@/lib/streams";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ stream?: string }>;
};

export default function SubjectExamsPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<div className="page-wrap ref-page-wrap"><LoadingState label="Loading exam years…" /></div>}>
      <SubjectExamsContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function SubjectExamsContent({ params, searchParams }: Props) {
  const { slug } = await params;
  const { stream: streamParam } = await searchParams;
  const validStream = streamParam && isStreamSlug(streamParam) ? streamParam : null;

  let subject: { id: string; name: string; slug: string } | null = null;
  let unavailable = false;
  let papers: Awaited<ReturnType<typeof loadCourseExamGroups>>["papers"] = [];
  let topics: Awaited<ReturnType<typeof loadCourseExamGroups>>["topics"] = [];
  let totalQuestions = 0;

  try {
    const supabase = await createSupabaseServerClient();
    const subjectResult = await supabase
      .from("subjects")
      .select("id, name, slug")
      .eq("slug", slug)
      .maybeSingle();

    if (subjectResult.error) unavailable = true;
    else subject = subjectResult.data;

    if (subject && !unavailable) {
      const grouped = await loadCourseExamGroups(supabase, subject.id);
      if (grouped.error) {
        unavailable = true;
      } else {
        papers = grouped.papers;
        topics = grouped.topics;
        totalQuestions = grouped.totalQuestions;
      }
    }
  } catch {
    unavailable = true;
  }

  if (unavailable) {
    return (
      <div className="page-wrap ref-page-wrap">
        <ErrorState message="Exams for this course are temporarily unavailable." />
      </div>
    );
  }
  if (!subject) notFound();

  return (
    <div className="page-wrap ref-page-wrap">
      <ExamYearPicker
        courseName={subject.name}
        courseSlug={subject.slug}
        streamParam={validStream}
        papers={papers}
        topics={topics}
        totalQuestions={totalQuestions}
      />
    </div>
  );
}
