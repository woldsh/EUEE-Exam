import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Answer = "A" | "B" | "C" | "D";

function isAnswer(value: unknown): value is Answer {
  return value === "A" || value === "B" || value === "C" || value === "D";
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ attemptId: string; questionId: string }> },
) {
  const check = await requireUser();
  if (!check.ok) return check.response;

  const { attemptId, questionId } = await params;
  if (!UUID_PATTERN.test(attemptId) || !UUID_PATTERN.test(questionId)) {
    return NextResponse.json({ error: "Invalid practice or question ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const selectedAnswer = typeof body === "object" && body !== null
    ? (body as { selectedAnswer?: unknown }).selectedAnswer
    : null;
  if (!isAnswer(selectedAnswer)) {
    return NextResponse.json({ error: "selectedAnswer must be A, B, C, or D." }, { status: 400 });
  }

  const { supabase, admin, userId } = check.context;
  const { data: attempt, error: attemptError } = await supabase
    .from("exam_attempts")
    .select("id")
    .eq("id", attemptId)
    .eq("user_id", userId)
    .eq("attempt_type", "practice")
    .eq("status", "in_progress")
    .maybeSingle();
  if (attemptError) return NextResponse.json({ error: "The practice session could not be checked." }, { status: 503 });
  if (!attempt) return NextResponse.json({ error: "Practice session not found or already finished." }, { status: 404 });

  const { data: savedAnswer, error: saveError } = await supabase
    .from("attempt_answers")
    .update({ selected_answer: selectedAnswer })
    .eq("attempt_id", attemptId)
    .eq("question_id", questionId)
    .eq("user_id", userId)
    .select("question_id")
    .maybeSingle();
  if (saveError) return NextResponse.json({ error: "Your answer could not be saved." }, { status: 503 });
  if (!savedAnswer) return NextResponse.json({ error: "Question is not part of this practice session." }, { status: 404 });

  const { data: question, error: questionError } = await admin
    .from("questions")
    .select("correct_answer, explanation")
    .eq("id", questionId)
    .maybeSingle();
  if (questionError || !question) return NextResponse.json({ error: "Answer feedback could not be loaded." }, { status: 503 });

  return NextResponse.json(
    {
      selectedAnswer,
      feedback: {
        isCorrect: selectedAnswer === question.correct_answer,
        correctAnswer: question.correct_answer,
        explanation: question.explanation,
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
