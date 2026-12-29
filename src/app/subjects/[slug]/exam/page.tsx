import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ExamRunner } from "@/components/exams/exam-runner";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { isStreamSlug } from "@/lib/streams";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    exam_id?: string;
    source?: string;
    topic_id?: string;
    title?: string;
    stream?: string;
  }>;
};

export default function CourseExamPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<div className="page-wrap ref-page-wrap"><LoadingState label="Loading exam…" /></div>}>
      <CourseExamContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function CourseExamContent({ params, searchParams }: Props) {
  const { slug } = await params;
  const { exam_id, source, topic_id, title, stream } = await searchParams;
  const validStream = stream && isStreamSlug(stream) ? stream : null;

  let subject: { id: string; name: string; slug: string } | null = null;
  let unavailable = false;

  try {
    const supabase = await createSupabaseServerClient();
    const res = await supabase
      .from("subjects")
      .select("id, name, slug")
      .eq("slug", slug)
      .maybeSingle();
    if (res.error) unavailable = true;
    else subject = res.data;
  } catch {
    unavailable = true;
  }

  if (unavailable) {
    return (
      <div className="page-wrap ref-page-wrap">
        <ErrorState message="This exam is temporarily unavailable. Please try again." />
      </div>
    );
  }
  if (!subject) notFound();

  const examTitle = title?.trim() || (source && source !== "__all__" ? source : subject.name);

  return (
    <div className="page-wrap ref-page-wrap exam-focus-wrap">
      <ExamRunner
        courseSlug={subject.slug}
        courseName={subject.name}
        examTitle={examTitle}
        examId={exam_id ?? null}
        source={source ?? (exam_id || topic_id ? null : "__all__")}
        topicId={topic_id ?? null}
        streamParam={validStream}
      />
    </div>
  );
}
