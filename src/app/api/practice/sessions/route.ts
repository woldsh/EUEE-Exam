import { randomInt } from "node:crypto";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { inferStreamFromSlug, isAcademicStream } from "@/lib/streams";
import { FREE_QUESTION_LIMIT, hasStreamAccess } from "@/lib/subscriptions";
import { getUserAccessStatus } from "@/lib/subscriptions-server";

const QUESTION_COUNTS = new Set([10, 20, 50]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function shuffle<T>(values: T[]) {
  for (let index = values.length - 1; index > 0; index -= 1) {
    const other = randomInt(index + 1);
    [values[index], values[other]] = [values[other], values[index]];
  }
  return values;
}

export async function GET(request: Request) {
  const check = await requireUser();
  if (!check.ok) return check.response;

  const subjectSlug = new URL(request.url).searchParams.get("subject_slug")?.trim();
  if (!subjectSlug || subjectSlug.length > 80) {
    return NextResponse.json({ error: "A valid subject_slug is required." }, { status: 400 });
  }

  const { supabase, admin, userId } = check.context;
  const { data: subject, error: subjectError } = await supabase
    .from("subjects")
    .select("id")
    .eq("slug", subjectSlug)
    .maybeSingle();
  if (subjectError) return NextResponse.json({ error: "The subject could not be loaded." }, { status: 503 });
  if (!subject) return NextResponse.json({ error: "Subject not found." }, { status: 404 });

  const { data: attempt, error: attemptError } = await supabase
    .from("exam_attempts")
    .select("id, total_questions, started_at")
    .eq("user_id", userId)
    .eq("subject_id", subject.id)
    .eq("attempt_type", "practice")
    .eq("status", "in_progress")
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (attemptError) return NextResponse.json({ error: "Your practice session could not be loaded." }, { status: 503 });
  if (!attempt) return NextResponse.json({ session: null }, { headers: { "Cache-Control": "no-store" } });

  const { data: answers, error: answersError } = await admin
    .from("attempt_answers")
    .select("question_id, question_order, selected_answer, is_correct")
    .eq("attempt_id", attempt.id)
    .eq("user_id", userId)
    .order("question_order", { ascending: true });
  if (answersError) return NextResponse.json({ error: "Practice answers could not be loaded." }, { status: 503 });
  if (!answers?.length) return NextResponse.json({ error: "The practice question set is unavailable." }, { status: 503 });

  const questionIds = answers.map((answer) => answer.question_id);
  const { data: questions, error: questionsError } = await admin
    .from("questions")
    .select("id, question_text, option_a, option_b, option_c, option_d, correct_answer, explanation, image_url, difficulty, source, question_number")
    .in("id", questionIds);
  if (questionsError) return NextResponse.json({ error: "Practice questions could not be loaded." }, { status: 503 });
  const questionsById = new Map((questions ?? []).map((question) => [question.id, question]));
  const answersById = new Map(answers.map((answer) => [answer.question_id, answer]));
  const orderedQuestions = questionIds.flatMap((id) => {
    const question = questionsById.get(id);
    const answer = answersById.get(id);
    if (!question || !answer) return [];
    return [{
      id: question.id,
      questionText: question.question_text,
      imageUrl: question.image_url,
      difficulty: question.difficulty,
      source: question.source,
      questionNumber: question.question_number,
      options: { A: question.option_a, B: question.option_b, C: question.option_c, D: question.option_d },
      selectedAnswer: answer.selected_answer,
      feedback: answer.selected_answer === null ? null : {
        isCorrect: answer.is_correct,
        correctAnswer: question.correct_answer,
        explanation: question.explanation,
      },
    }];
  });

  return NextResponse.json(
    { session: { attemptId: attempt.id, startedAt: attempt.started_at, questions: orderedQuestions } },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const check = await requireUser();
  if (!check.ok) return check.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (!isRecord(body) || typeof body.subjectSlug !== "string" || body.subjectSlug.trim().length > 80) {
    return NextResponse.json({ error: "A valid subjectSlug is required." }, { status: 400 });
  }
  const questionCount = body.questionCount;
  if (typeof questionCount !== "number" || !QUESTION_COUNTS.has(questionCount)) {
    return NextResponse.json({ error: "questionCount must be 10, 20, or 50." }, { status: 400 });
  }

  const { supabase, admin, userId } = check.context;
  const { data: subject, error: subjectError } = await supabase
    .from("subjects")
    .select("id, slug, stream")
    .eq("slug", body.subjectSlug.trim())
    .maybeSingle();
  if (subjectError) return NextResponse.json({ error: "The subject could not be loaded." }, { status: 503 });
  if (!subject) return NextResponse.json({ error: "Subject not found." }, { status: 404 });

  const courseStream = isAcademicStream(subject.stream) ? subject.stream : inferStreamFromSlug(subject.slug);
  const access = await getUserAccessStatus(admin, userId);
  const hasCourseAccess = hasStreamAccess(access, courseStream);

  const candidates: { id: string }[] = [];
  if (!hasCourseAccess) {
    const { data, error } = await supabase
      .from("questions")
      .select("id")
      .eq("subject_id", subject.id)
      .order("question_number", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: true })
      .limit(FREE_QUESTION_LIMIT);
    if (error) return NextResponse.json({ error: "Questions could not be loaded." }, { status: 503 });
    candidates.push(...(data ?? []));
  } else {
    for (let offset = 0; ; offset += 1_000) {
      const { data, error } = await supabase
        .from("questions")
        .select("id")
        .eq("subject_id", subject.id)
        .order("id")
        .range(offset, offset + 999);
      if (error) return NextResponse.json({ error: "Questions could not be loaded." }, { status: 503 });
      candidates.push(...(data ?? []));
      if (!data || data.length < 1_000) break;
    }
  }
  if (!candidates.length) return NextResponse.json({ error: "No practice questions are available for this subject yet." }, { status: 404 });

  const selectedQuestions = shuffle([...candidates]).slice(0, questionCount);
  const { data: attempt, error: attemptError } = await supabase
    .from("exam_attempts")
    .insert({
      user_id: userId,
      subject_id: subject.id,
      exam_id: null,
      attempt_type: "practice",
      total_questions: selectedQuestions.length,
    })
    .select("id")
    .single();
  if (attemptError || !attempt) return NextResponse.json({ error: "A practice session could not be started." }, { status: 503 });

  const { error: answersError } = await supabase.from("attempt_answers").insert(
    selectedQuestions.map((question, index) => ({
      attempt_id: attempt.id,
      user_id: userId,
      question_id: question.id,
      question_order: index + 1,
      selected_answer: null,
    })),
  );
  if (answersError) {
    const { error: cleanupError } = await supabase.from("exam_attempts").delete().eq("id", attempt.id).eq("user_id", userId);
    if (cleanupError) {
      return NextResponse.json({ error: "Practice setup failed and its incomplete session could not be removed." }, { status: 503 });
    }
    return NextResponse.json({ error: "Practice questions could not be prepared." }, { status: 503 });
  }

  return NextResponse.json({ attemptId: attempt.id }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
