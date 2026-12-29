import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ExamYearPicker } from "@/components/exams/exam-year-picker";
import { ErrorState, LoadingState } from "@/components/ui/states";
import {
  monthNumberToName,
  parseSourceMetadata,
  sortExamPapers,
  type CourseTopicGroup,
  type ExamPaperGroup,
} from "@/lib/exams";
import { getUserAccessStatus } from "@/lib/subscription-access";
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
  let papers: ExamPaperGroup[] = [];
  let topics: CourseTopicGroup[] = [];
  let totalQuestions = 0;
  let hasFullAccess = false;
  let unavailable = false;

  try {
    const supabase = await createSupabaseServerClient();
    const { data: authData } = await supabase.auth.getUser();
    if (authData.user) {
      const access = await getUserAccessStatus(authData.user.id);
      hasFullAccess = access.hasFullAccess;
    }
    const subjectResult = await supabase
      .from("subjects")
      .select("id, name, slug")
      .eq("slug", slug)
      .maybeSingle();

    if (subjectResult.error) unavailable = true;
    else subject = subjectResult.data;

    if (subject && !unavailable) {
      const allQuestions: { exam_id: string | null; source: string | null; topic_id: string | null }[] = [];
      for (let offset = 0; ; offset += 1_000) {
        const qRes = await supabase
          .from("questions")
          .select("exam_id, source, topic_id")
          .eq("subject_id", subject.id)
          .order("id")
          .range(offset, offset + 999);
        if (qRes.error) {
          unavailable = true;
          break;
        }
        const chunk = qRes.data ?? [];
        allQuestions.push(...chunk);
        if (chunk.length < 1_000) break;
      }

      if (!unavailable) {
        totalQuestions = allQuestions.length;

        // 1. Group by linked exam_id or source string (e.g., "ESSLCE 2026 July").
        const examCounts = new Map<string, number>();
        const sourceCounts = new Map<string, number>();
        const topicCounts = new Map<string, number>();

        for (const row of allQuestions) {
          if (row.exam_id) {
            examCounts.set(row.exam_id, (examCounts.get(row.exam_id) ?? 0) + 1);
          } else if (row.source && row.source.trim()) {
            const label = row.source.trim();
            sourceCounts.set(label, (sourceCounts.get(label) ?? 0) + 1);
          } else {
            sourceCounts.set("General Question Bank", (sourceCounts.get("General Question Bank") ?? 0) + 1);
          }
          if (row.topic_id) {
            topicCounts.set(row.topic_id, (topicCounts.get(row.topic_id) ?? 0) + 1);
          }
        }

        const collectedPapers: ExamPaperGroup[] = [];

        if (examCounts.size > 0) {
          const examResult = await supabase
            .from("exams")
            .select("id, name, year, month")
            .in("id", [...examCounts.keys()]);
          if (!examResult.error) {
            for (const exam of examResult.data ?? []) {
              const monthLabel = monthNumberToName(exam.month);
              const monthPart = monthLabel ? ` (${monthLabel})` : "";
              const cleanName = exam.name.trim();
              collectedPapers.push({
                key: `exam:${exam.id}`,
                filterType: "exam_id",
                filterValue: exam.id,
                title: `${exam.year}${monthPart} ${cleanName}`,
                shortLabel: `Year ${exam.year}${monthPart}${cleanName.includes("Set ") ? ` · ${cleanName.match(/Set \d+/)?.[0] ?? ""}` : ""}`,
                year: exam.year,
                monthLabel,
                monthOrder: exam.month ?? 0,
                questionCount: examCounts.get(exam.id) ?? 0,
              });
            }
          }
        }

        for (const [source, count] of sourceCounts.entries()) {
          const parsed = parseSourceMetadata(source);
          collectedPapers.push({
            key: `source:${source}`,
            filterType: "source",
            filterValue: source,
            title: parsed.title,
            shortLabel: parsed.shortLabel,
            year: parsed.year,
            monthLabel: parsed.monthLabel,
            monthOrder: parsed.monthOrder,
            questionCount: count,
          });
        }

        papers = sortExamPapers(collectedPapers);

        // 2. Load topic groups with counts.
        if (topicCounts.size > 0) {
          const topicResult = await supabase
            .from("topics")
            .select("id, name, slug")
            .in("id", [...topicCounts.keys()])
            .order("name");
          if (!topicResult.error) {
            topics = (topicResult.data ?? []).map((t) => ({
              id: t.id,
              name: t.name,
              slug: t.slug,
              questionCount: topicCounts.get(t.id) ?? 0,
            }));
          }
        }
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
        hasFullAccess={hasFullAccess}
      />
    </div>
  );
}
