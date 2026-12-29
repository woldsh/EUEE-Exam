import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { getFreePaperKeyForCourse, getUserAccessStatus } from "@/lib/subscription-access";
import { FREE_QUESTION_LIMIT } from "@/lib/subscriptions";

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
    .select("id, name, slug")
    .eq("slug", subjectSlug)
    .maybeSingle();

  if (subjectError) {
    return NextResponse.json({ error: "Course could not be loaded." }, { status: 503 });
  }
  if (!subject) {
    return NextResponse.json({ error: "Course not found." }, { status: 404 });
  }

  // Enforce subscription access server-side!
  const access = await getUserAccessStatus(userId, admin);
  let enforceFreeLimit = false;

  if (!access.hasFullAccess) {
    if (topicId) {
      return NextResponse.json(
        {
          error: "Topic exams require an active subscription. Subscribe to unlock all exams and questions.",
          locked: true,
          course: subject,
        },
        { status: 402, headers: { "Cache-Control": "no-store" } },
      );
    }

    const freePaper = await getFreePaperKeyForCourse(subject.id, admin);
    const isFreePaper =
      (examId && freePaper?.type === "exam_id" && examId === freePaper.value) ||
      (source && source !== "__all__" && freePaper?.type === "source" && source === freePaper.value) ||
      (!examId && (!source || source === "__all__"));

    if (!isFreePaper) {
      return NextResponse.json(
        {
          error: "This full exam paper is locked. Only the first 35 questions of the free preview exam are available without a subscription.",
          locked: true,
          course: subject,
        },
        { status: 402, headers: { "Cache-Control": "no-store" } },
      );
    }

    enforceFreeLimit = true;
  }

  let query = admin
    .from("questions")
    .select(
      includeAnswers
        ? "id, question_text, option_a, option_b, option_c, option_d, correct_answer, explanation, image_url, difficulty, source, question_number, topic_id, exam_id"
        : "id, question_text, option_a, option_b, option_c, option_d, image_url, difficulty, source, question_number, topic_id, exam_id",
    )
    .eq("subject_id", subject.id);

  if (examId) {
    query = query.eq("exam_id", examId);
  } else if (source === "__all__") {
    // Load all questions for this course (still capped at 35 if free).
  } else if (source) {
    query = query.eq("source", source);
  } else if (topicId) {
    query = query.eq("topic_id", topicId);
  }

  const { data: rows, error: rowsError } = await query
    .order("question_number", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true })
    .limit(500);

  if (rowsError) {
    return NextResponse.json({ error: "Questions could not be loaded." }, { status: 503 });
  }

  const allRawRows = (rows ?? []) as unknown as {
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

  const totalQuestions = allRawRows.length;
  const visibleRows = enforceFreeLimit ? allRawRows.slice(0, FREE_QUESTION_LIMIT) : allRawRows;
  const lockedCount = Math.max(0, totalQuestions - visibleRows.length);

  const topicIds = [...new Set(visibleRows.flatMap((row) => (row.topic_id ? [row.topic_id] : [])))];
  const topicNameById = new Map<string, string>();
  if (topicIds.length) {
    const { data: topics } = await admin.from("topics").select("id, name").in("id", topicIds);
    for (const t of topics ?? []) topicNameById.set(t.id, t.name);
  }

  const questions = visibleRows.map((row) => ({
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
      lockedCount,
      freeLimit: FREE_QUESTION_LIMIT,
      hasFullAccess: access.hasFullAccess,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
