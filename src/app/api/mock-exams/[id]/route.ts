import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { calculatePercentile, getMockEventStatus } from "@/lib/growth";
import type { Json } from "@/lib/supabase/database.types";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const check = await requireUser();
  if (!check.ok) return check.response;
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) return NextResponse.json({ error: "Invalid event ID." }, { status: 400 });

  const { admin, userId } = check.context;
  const eventRes = await admin.from("mock_exam_events").select("*").eq("id", id).eq("is_published", true).maybeSingle();
  if (eventRes.error || !eventRes.data) {
    return NextResponse.json({ error: "Mock exam event not found." }, { status: 404 });
  }
  const event = eventRes.data;
  const status = getMockEventStatus(event.starts_at, event.ends_at);

  const [subjectRes, mySubRes, countRes] = await Promise.all([
    admin.from("subjects").select("name, slug").eq("id", event.subject_id).maybeSingle(),
    admin.from("mock_exam_submissions").select("*").eq("event_id", event.id).eq("user_id", userId).maybeSingle(),
    admin.from("mock_exam_submissions").select("id", { count: "exact", head: true }).eq("event_id", event.id),
  ]);

  const baseEvent = {
    id: event.id,
    title: event.title,
    description: event.description,
    stream: event.stream,
    subjectName: subjectRes.data?.name ?? "Course",
    startsAt: event.starts_at,
    endsAt: event.ends_at,
    durationMinutes: event.duration_minutes,
    status,
    participantsCount: countRes.count ?? 0,
    submitted: Boolean(mySubRes.data),
  };

  if (status === "upcoming") {
    return NextResponse.json({ event: baseEvent, questions: [], leaderboard: [] });
  }

  if (status === "ended") {
    const subsRes = await admin
      .from("mock_exam_submissions")
      .select("user_id, score, total_questions, accuracy_pct, duration_seconds, submitted_at")
      .eq("event_id", event.id)
      .order("score", { ascending: false })
      .order("duration_seconds", { ascending: true })
      .limit(200);

    const subs = subsRes.data ?? [];
    const userIds = subs.map((s) => s.user_id);
    const usersRes = userIds.length
      ? await admin.from("users").select("id, display_name, username").in("id", userIds)
      : { data: [] as { id: string; display_name: string | null; username: string | null }[] };
    const userMap = new Map((usersRes.data ?? []).map((u) => [u.id, u]));

    const myIdx = subs.findIndex((s) => s.user_id === userId);
    const myResult =
      myIdx >= 0
        ? {
            score: subs[myIdx].score,
            totalQuestions: subs[myIdx].total_questions,
            accuracyPct: Number(subs[myIdx].accuracy_pct),
            durationSeconds: subs[myIdx].duration_seconds,
            rank: myIdx + 1,
            percentile: calculatePercentile(myIdx + 1, subs.length),
          }
        : null;

    return NextResponse.json({
      event: baseEvent,
      myResult,
      questions: [],
      leaderboard: subs.slice(0, 50).map((s, idx) => {
        const u = userMap.get(s.user_id);
        return {
          rank: idx + 1,
          percentile: calculatePercentile(idx + 1, subs.length),
          displayName: u?.display_name || "Student",
          username: u?.username ?? null,
          isMe: s.user_id === userId,
          score: s.score,
          totalQuestions: s.total_questions,
          accuracyPct: Number(s.accuracy_pct),
          durationSeconds: s.duration_seconds,
        };
      }),
    });
  }

  // Live & not submitted: return questions WITHOUT correct_answer / explanation!
  if (mySubRes.data) {
    return NextResponse.json({
      event: baseEvent,
      resultsLocked: true,
      questions: [],
      leaderboard: [],
    });
  }

  const qRes = await admin
    .from("questions")
    .select("id, question_text, option_a, option_b, option_c, option_d, image_url, question_number")
    .eq("exam_id", event.exam_id)
    .order("question_number", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true });

  return NextResponse.json({
    event: baseEvent,
    resultsLocked: true,
    questions: (qRes.data ?? []).map((q) => ({
      id: q.id,
      questionText: q.question_text,
      options: { A: q.option_a, B: q.option_b, C: q.option_c, D: q.option_d },
      imageUrl: q.image_url,
      questionNumber: q.question_number,
    })),
    leaderboard: [],
  });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const check = await requireUser();
  if (!check.ok) return check.response;
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) return NextResponse.json({ error: "Invalid event ID." }, { status: 400 });

  const { admin, userId } = check.context;
  const eventRes = await admin.from("mock_exam_events").select("*").eq("id", id).eq("is_published", true).maybeSingle();
  if (eventRes.error || !eventRes.data) {
    return NextResponse.json({ error: "Mock exam event not found." }, { status: 404 });
  }
  const event = eventRes.data;
  if (getMockEventStatus(event.starts_at, event.ends_at) !== "live") {
    return NextResponse.json({ error: "This mock exam window is not currently open." }, { status: 400 });
  }

  const already = await admin
    .from("mock_exam_submissions")
    .select("id")
    .eq("event_id", event.id)
    .eq("user_id", userId)
    .maybeSingle();
  if (already.data) {
    return NextResponse.json({ error: "You have already submitted this mock exam." }, { status: 409 });
  }

  let body: { answers?: Record<string, string>; durationSeconds?: number };
  try {
    body = (await request.json()) as { answers?: Record<string, string>; durationSeconds?: number };
  } catch {
    return NextResponse.json({ error: "Invalid submission." }, { status: 400 });
  }

  const answersMap = body.answers && typeof body.answers === "object" ? body.answers : {};
  const durationSeconds = Math.max(1, Math.min(event.duration_minutes * 60 + 60, Math.round(Number(body.durationSeconds ?? 0) || 1)));

  const qRes = await admin.from("questions").select("id, correct_answer").eq("exam_id", event.exam_id);
  const questions = qRes.data ?? [];
  let score = 0;
  const sanitizedAnswers: Record<string, string> = {};
  for (const q of questions) {
    const picked = typeof answersMap[q.id] === "string" ? answersMap[q.id].toUpperCase() : "";
    if (picked === "A" || picked === "B" || picked === "C" || picked === "D") {
      sanitizedAnswers[q.id] = picked;
      if (picked === q.correct_answer) score += 1;
    }
  }
  const total = questions.length;
  const accuracyPct = total > 0 ? Math.round((score / total) * 10000) / 100 : 0;

  const ins = await admin.from("mock_exam_submissions").insert({
    event_id: event.id,
    user_id: userId,
    answers_json: sanitizedAnswers as Json,
    score,
    total_questions: total,
    accuracy_pct: accuracyPct,
    duration_seconds: durationSeconds,
  });

  if (ins.error) {
    return NextResponse.json({ error: "Could not save your mock exam submission." }, { status: 503 });
  }

  // DO NOT leak score until the event window closes!
  return NextResponse.json({
    submitted: true,
    resultsLocked: true,
    endsAt: event.ends_at,
    answeredCount: Object.keys(sanitizedAnswers).length,
    totalQuestions: total,
    message: "Submission recorded! Your score, national rank, and percentile unlock when the exam window closes.",
  });
}
