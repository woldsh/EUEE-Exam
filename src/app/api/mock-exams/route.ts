import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { calculatePercentile, getMockEventStatus } from "@/lib/growth";

export async function GET() {
  const check = await requireUser();
  if (!check.ok) return check.response;
  const { admin, userId } = check.context;

  const eventsRes = await admin
    .from("mock_exam_events")
    .select("*")
    .eq("is_published", true)
    .order("starts_at", { ascending: false })
    .limit(30);

  if (eventsRes.error) {
    return NextResponse.json({ events: [] }, { headers: { "Cache-Control": "no-store" } });
  }

  const events = eventsRes.data ?? [];
  if (events.length === 0) return NextResponse.json({ events: [] });

  const eventIds = events.map((e) => e.id);
  const [subjectsRes, examsRes, allSubsRes] = await Promise.all([
    admin.from("subjects").select("id, name, slug"),
    admin.from("exams").select("id, name, year"),
    admin
      .from("mock_exam_submissions")
      .select("event_id, user_id, score, total_questions, accuracy_pct, duration_seconds, submitted_at")
      .in("event_id", eventIds),
  ]);

  const subjectMap = new Map((subjectsRes.data ?? []).map((s) => [s.id, s]));
  const examMap = new Map((examsRes.data ?? []).map((e) => [e.id, `${e.year} ${e.name}`]));

  const subsByEvent = new Map<string, typeof allSubsRes.data>();
  for (const s of allSubsRes.data ?? []) {
    const list = subsByEvent.get(s.event_id) ?? [];
    list.push(s);
    subsByEvent.set(s.event_id, list);
  }

  const nowMs = Date.now();
  return NextResponse.json(
    {
      events: events.map((event) => {
        const status = getMockEventStatus(event.starts_at, event.ends_at, nowMs);
        const list = (subsByEvent.get(event.id) ?? []).sort(
          (a, b) => b.score - a.score || a.duration_seconds - b.duration_seconds,
        );
        const myIndex = list.findIndex((s) => s.user_id === userId);
        const mySub = myIndex >= 0 ? list[myIndex] : null;
        const subject = subjectMap.get(event.subject_id);

        return {
          id: event.id,
          title: event.title,
          description: event.description,
          stream: event.stream,
          subjectName: subject?.name ?? "Course",
          subjectSlug: subject?.slug ?? null,
          examLabel: examMap.get(event.exam_id) ?? "Exam",
          startsAt: event.starts_at,
          endsAt: event.ends_at,
          durationMinutes: event.duration_minutes,
          status,
          participantsCount: list.length,
          submitted: Boolean(mySub),
          myResult:
            mySub && status === "ended"
              ? {
                  score: mySub.score,
                  totalQuestions: mySub.total_questions,
                  accuracyPct: Number(mySub.accuracy_pct),
                  rank: myIndex + 1,
                  percentile: calculatePercentile(myIndex + 1, list.length),
                }
              : null,
        };
      }),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
