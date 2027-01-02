import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  const { admin } = check.context;
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const subjectId = (url.searchParams.get("subject_id") ?? "").trim();
  const examId = (url.searchParams.get("exam_id") ?? "").trim();
  const difficulty = (url.searchParams.get("difficulty") ?? "").trim().toLowerCase();
  const hasImage = (url.searchParams.get("has_image") ?? "").trim().toLowerCase();

  const page = Math.max(1, Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
  const pageSize = Math.min(50, Math.max(5, Number.parseInt(url.searchParams.get("page_size") ?? "20", 10) || 20));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = admin
    .from("questions")
    .select(
      "id, subject_id, exam_id, topic_id, question_text, option_a, option_b, option_c, option_d, correct_answer, explanation, image_url, difficulty, source, question_number, updated_at",
      { count: "exact" },
    );

  if (subjectId && UUID_PATTERN.test(subjectId)) {
    query = query.eq("subject_id", subjectId);
  }
  if (examId === "none") {
    query = query.is("exam_id", null);
  } else if (examId && UUID_PATTERN.test(examId)) {
    query = query.eq("exam_id", examId);
  }
  if (difficulty === "easy" || difficulty === "medium" || difficulty === "hard") {
    query = query.eq("difficulty", difficulty);
  }
  if (hasImage === "true") {
    query = query.not("image_url", "is", null).neq("image_url", "");
  } else if (hasImage === "false") {
    query = query.or("image_url.is.null,image_url.eq.");
  }
  if (q) {
    const safe = q.replace(/[,()%*]/g, " ").trim();
    if (safe) {
      const pattern = `%${safe}%`;
      query = query.or(
        `question_text.ilike.${pattern},option_a.ilike.${pattern},option_b.ilike.${pattern},option_c.ilike.${pattern},option_d.ilike.${pattern},source.ilike.${pattern},explanation.ilike.${pattern}`,
      );
    }
  }

  const { data, count, error } = await query
    .order("question_number", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) {
    return NextResponse.json({ error: "Questions could not be loaded." }, { status: 503 });
  }

  const rows = data ?? [];
  const subjectIds = [...new Set(rows.map((r) => r.subject_id).filter(Boolean))];
  const examIds = [...new Set(rows.flatMap((r) => (r.exam_id ? [r.exam_id] : [])))];
  const topicIds = [...new Set(rows.flatMap((r) => (r.topic_id ? [r.topic_id] : [])))];

  const [subjectsRes, examsRes, topicsRes] = await Promise.all([
    subjectIds.length
      ? admin.from("subjects").select("id, name, slug").in("id", subjectIds)
      : Promise.resolve({ data: [] as { id: string; name: string; slug: string }[], error: null }),
    examIds.length
      ? admin.from("exams").select("id, name, year, month").in("id", examIds)
      : Promise.resolve({ data: [] as { id: string; name: string; year: number; month: number | null }[], error: null }),
    topicIds.length
      ? admin.from("topics").select("id, name").in("id", topicIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[], error: null }),
  ]);

  const subjectMap = new Map((subjectsRes.data ?? []).map((s) => [s.id, s]));
  const examMap = new Map((examsRes.data ?? []).map((e) => [e.id, e]));
  const topicMap = new Map((topicsRes.data ?? []).map((t) => [t.id, t]));

  const total = count ?? rows.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return NextResponse.json(
    {
      questions: rows.map((row) => {
        const subject = subjectMap.get(row.subject_id);
        const exam = row.exam_id ? examMap.get(row.exam_id) : undefined;
        const topic = row.topic_id ? topicMap.get(row.topic_id) : undefined;
        return {
          id: row.id,
          subjectId: row.subject_id,
          subjectName: subject?.name ?? "Unknown course",
          subjectSlug: subject?.slug ?? null,
          examId: row.exam_id,
          examLabel: exam ? `${exam.year} ${exam.name}` : null,
          topicId: row.topic_id,
          topicName: topic?.name ?? null,
          questionText: row.question_text,
          options: {
            A: row.option_a,
            B: row.option_b,
            C: row.option_c,
            D: row.option_d,
          },
          correctAnswer: row.correct_answer,
          explanation: row.explanation,
          imageUrl: row.image_url,
          difficulty: row.difficulty,
          source: row.source,
          questionNumber: row.question_number,
          updatedAt: row.updated_at,
        };
      }),
      total,
      page,
      pageSize,
      totalPages,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
