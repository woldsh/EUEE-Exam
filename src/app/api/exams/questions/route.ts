import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { loadCourseExamGroups } from "@/lib/exam-groups-server";
import { inferStreamFromSlug, isAcademicStream } from "@/lib/streams";
import { FREE_QUESTION_LIMIT, hasStreamAccess } from "@/lib/subscriptions";
import { getUserAccessStatus } from "@/lib/subscriptions-server";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const check = await requireUser();
  if (!check.ok) return check.response;

  const { searchParams } = new URL(request.url);
  const subjectSlug = searchParams.get("subject_slug")?.trim().toLowerCase();
  const examId = searchParams.get("exam_id")?.trim() || null;
  const source = searchParams.get("source")?.trim() || null;
  const topicId = searchParams.get("topic_id")?.trim() || null;
  const includeAnswers = searchParams.get("include_answers") === "true";

  if (!subjectSlug || subjectSlug.length > 80) {
    return NextResponse.json({ error: "A valid subject_slug is required." }, { status: 400 });
  }
  if (examId && !UUID_PATTERN.test(examId)) {
    return NextResponse.json({ error: "Invalid exam_id." }, { status: 400 });
  }
  if (topicId && !UUID_PATTERN.test(topicId)) {
    return NextResponse.json({ error: "Invalid topic_id." }, { status: 400 });
  }

  const { admin, userId } = check.context;
  const { data: subject, error: subjectError } = await admin
    .from("subjects")
    .select("id, name, slug, stream")
    .eq("slug", subjectSlug)
    .maybeSingle();

  if (subjectError) {
    return NextResponse.json({ error: "Course could not be loaded." }, { status: 503 });
  }
  if (!subject) {
    return NextResponse.json({ error: "Course not found." }, { status: 404 });
  }

  const courseStream = isAcademicStream(subject.stream) ? subject.stream : inferStreamFromSlug(subject.slug);
  const access = await getUserAccessStatus(admin, userId);
  const hasCourseAccess = hasStreamAccess(access, courseStream);

  // Enforce locked papers server-side for users without access to THIS course's stream.
  if (!hasCourseAccess) {
    if (topicId) {
      return NextResponse.json(
        {
          course: subject,
          questions: [],
          totalQuestions: 0,
          freeLimit: FREE_QUESTION_LIMIT,
          hasFullAccess: false,
          locked: true,
          isTruncated: false,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const { papers } = await loadCourseExamGroups(admin, subject.id);
    const firstPaper = papers[0] ?? null;

    if (firstPaper) {
      const requestedIsFirst =
        (examId && firstPaper.filterType === "exam_id" && firstPaper.filterValue === examId) ||
        (source &&
          source !== "__all__" &&
          firstPaper.filterType === "source" &&
          firstPaper.filterValue === source) ||
        (!examId && (!source || source === "__all__"));

      if (!requestedIsFirst) {
        const matched = papers.find(
          (p) =>
            (examId && p.filterType === "exam_id" && p.filterValue === examId) ||
            (source && p.filterType === "source" && p.filterValue === source),
        );
        return NextResponse.json(
          {
            course: subject,
            questions: [],
            totalQuestions: matched?.questionCount ?? 0,
            freeLimit: FREE_QUESTION_LIMIT,
            hasFullAccess: false,
            locked: true,
            isTruncated: false,
          },
          { headers: { "Cache-Control": "no-store" } },
        );
      }
    }
  }

  let query = admin
    .from("questions")
    .select(
      includeAnswers
        ? "id, question_text, option_a, option_b, option_c, option_d, correct_answer, explanation, image_url, difficulty, source, question_number, topic_id, exam_id"
        : "id, question_text, option_a, option_b, option_c, option_d, image_url, difficulty, source, question_number, topic_id, exam_id",
      { count: "exact" },
    )
    .eq("subject_id", subject.id);

  if (examId) {
    query = query.eq("exam_id", examId);
  } else if (source === "__all__") {
    // Load all questions for this course.
  } else if (source) {
    query = query.eq("source", source);
  } else if (topicId) {
    query = query.eq("topic_id", topicId);
  }

  const limit = hasCourseAccess ? 500 : FREE_QUESTION_LIMIT;
  const { data: rows, count: totalCount, error: rowsError } = await query
    .order("question_number", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true })
    .limit(limit);

  if (rowsError) {
    return NextResponse.json({ error: "Questions could not be loaded." }, { status: 503 });
  }

  const rawRows = (rows ?? []) as unknown as {
    id: string;
    question_text: string;
    option_a: string;
    option_b: string;
    option_c: string;
    option_d: string;
    correct_answer?: "A" | "B" | "C" | "D";
    explanation?: string | null;
    image_url: string | null;
    difficulty: "easy" | "medium" | "hard";
    source: string | null;
    question_number: number | null;
    topic_id: string | null;
    exam_id: string | null;
  }[];

  const totalQuestions = totalCount ?? rawRows.length;
  const isTruncated = !hasCourseAccess && totalQuestions > rawRows.length;

  let durationMinutes = 180;
  const resolvedExamId = examId ?? rawRows.find((r) => r.exam_id)?.exam_id ?? null;
  if (resolvedExamId) {
    const examMeta = await admin
      .from("exams")
      .select("duration_minutes")
      .eq("id", resolvedExamId)
      .maybeSingle();
    if (!examMeta.error && typeof examMeta.data?.duration_minutes === "number" && examMeta.data.duration_minutes > 0) {
      durationMinutes = examMeta.data.duration_minutes;
    }
  }

  const topicIds = [...new Set(rawRows.flatMap((row) => (row.topic_id ? [row.topic_id] : [])))];
  const topicNameById = new Map<string, string>();
  if (topicIds.length) {
    const { data: topics } = await admin.from("topics").select("id, name").in("id", topicIds);
    for (const t of topics ?? []) topicNameById.set(t.id, t.name);
  }

  const questions = rawRows.map((row) => ({
    id: row.id,
    questionText: row.question_text,
    options: {
      A: row.option_a,
      B: row.option_b,
      C: row.option_c,
      D: row.option_d,
    },
    imageUrl: row.image_url,
    difficulty: row.difficulty,
    source: row.source,
    questionNumber: row.question_number,
    topicName: row.topic_id ? topicNameById.get(row.topic_id) ?? null : null,
    ...(includeAnswers
      ? {
          correctAnswer: row.correct_answer ?? null,
          explanation: row.explanation ?? null,
        }
      : {}),
  }));

  return NextResponse.json(
    {
      course: subject,
      questions,
      totalQuestions,
      freeLimit: FREE_QUESTION_LIMIT,
      durationMinutes,
      hasFullAccess: hasCourseAccess,
      courseStream,
      locked: false,
      isTruncated,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
