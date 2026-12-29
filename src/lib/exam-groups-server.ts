import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  monthNumberToName,
  parseSourceMetadata,
  sortExamPapers,
  type CourseTopicGroup,
  type ExamPaperGroup,
} from "@/lib/exams";

type DbClient =
  | ReturnType<typeof createSupabaseAdminClient>
  | Awaited<ReturnType<typeof createSupabaseServerClient>>;

export async function loadCourseExamGroups(
  client: DbClient,
  subjectId: string,
): Promise<{
  papers: ExamPaperGroup[];
  topics: CourseTopicGroup[];
  totalQuestions: number;
  error: boolean;
}> {
  const allQuestions: { exam_id: string | null; source: string | null; topic_id: string | null }[] = [];
  for (let offset = 0; ; offset += 1_000) {
    const qRes = await client
      .from("questions")
      .select("exam_id, source, topic_id")
      .eq("subject_id", subjectId)
      .order("id")
      .range(offset, offset + 999);
    if (qRes.error) {
      return { papers: [], topics: [], totalQuestions: 0, error: true };
    }
    const chunk = qRes.data ?? [];
    allQuestions.push(...chunk);
    if (chunk.length < 1_000) break;
  }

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
    const examResult = await client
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

  const papers = sortExamPapers(collectedPapers);
  let topics: CourseTopicGroup[] = [];

  if (topicCounts.size > 0) {
    const topicResult = await client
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

  return {
    papers,
    topics,
    totalQuestions: allQuestions.length,
    error: false,
  };
}
