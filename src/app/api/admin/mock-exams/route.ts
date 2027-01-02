import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";
import { isAcademicStream } from "@/lib/streams";
import type { AcademicStream } from "@/lib/supabase/database.types";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET() {
  const check = await requireAdmin();
  if (!check.ok) return check.response;
  const { admin } = check.context;

  const eventsRes = await admin
    .from("mock_exam_events")
    .select("*")
    .order("starts_at", { ascending: false })
    .limit(50);

  if (eventsRes.error) {
    return NextResponse.json({ error: "Mock exams table unavailable. Run the latest migration." }, { status: 503 });
  }

  const events = eventsRes.data ?? [];
  const subCounts = new Map<string, number>();
  if (events.length > 0) {
    const subs = await admin
      .from("mock_exam_submissions")
      .select("event_id")
      .in("event_id", events.map((e) => e.id));
    for (const s of subs.data ?? []) {
      subCounts.set(s.event_id, (subCounts.get(s.event_id) ?? 0) + 1);
    }
  }

  const [subjectsRes, examsRes] = await Promise.all([
    admin.from("subjects").select("id, name"),
    admin.from("exams").select("id, name, year"),
  ]);
  const subjectMap = new Map((subjectsRes.data ?? []).map((s) => [s.id, s.name]));
  const examMap = new Map((examsRes.data ?? []).map((e) => [e.id, `${e.year} ${e.name}`]));

  return NextResponse.json({
    events: events.map((e) => ({
      ...e,
      subjectName: subjectMap.get(e.subject_id) ?? "Course",
      examLabel: examMap.get(e.exam_id) ?? "Exam",
      participantsCount: subCounts.get(e.id) ?? 0,
    })),
  });
}

export async function POST(request: Request) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const title = typeof body.title === "string" ? body.title.trim() : "";
  const description = typeof body.description === "string" && body.description.trim() ? body.description.trim().slice(0, 500) : null;
  const subjectId = typeof body.subjectId === "string" ? body.subjectId.trim() : "";
  const examId = typeof body.examId === "string" ? body.examId.trim() : "";
  const startsAtRaw = typeof body.startsAt === "string" ? body.startsAt : "";
  const endsAtRaw = typeof body.endsAt === "string" ? body.endsAt : "";
  const durationMinutes = Number.parseInt(String(body.durationMinutes ?? 120), 10);
  const stream: AcademicStream = isAcademicStream(body.stream) ? body.stream : "both";

  if (title.length < 3 || title.length > 140) {
    return NextResponse.json({ error: "Title must be 3–140 characters." }, { status: 400 });
  }
  if (!UUID_PATTERN.test(subjectId) || !UUID_PATTERN.test(examId)) {
    return NextResponse.json({ error: "Select a valid course and exam paper." }, { status: 400 });
  }
  const startsMs = Date.parse(startsAtRaw);
  const endsMs = Date.parse(endsAtRaw);
  if (Number.isNaN(startsMs) || Number.isNaN(endsMs) || endsMs <= startsMs) {
    return NextResponse.json({ error: "End time must be after start time." }, { status: 400 });
  }
  if (!Number.isInteger(durationMinutes) || durationMinutes < 10 || durationMinutes > 360) {
    return NextResponse.json({ error: "Duration must be between 10 and 360 minutes." }, { status: 400 });
  }

  const created = await check.context.admin
    .from("mock_exam_events")
    .insert({
      title,
      description,
      stream,
      subject_id: subjectId,
      exam_id: examId,
      starts_at: new Date(startsMs).toISOString(),
      ends_at: new Date(endsMs).toISOString(),
      duration_minutes: durationMinutes,
      is_published: true,
      created_by: check.context.userId,
    })
    .select("*")
    .single();

  if (created.error || !created.data) {
    if (created.error?.code === "PGRST205" || created.error?.code === "42P01") {
      return NextResponse.json(
        { error: "Database migration 202701020001 is pending. Run npx supabase db push --remote=lmvuprljsiqpgkdvknad." },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: created.error?.message || "Could not schedule mock exam." }, { status: 503 });
  }

  return NextResponse.json({ event: created.data }, { status: 201 });
}
