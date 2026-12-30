import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";
import { loadLiveSubscriptionPlans } from "@/lib/plans-server";
import { inferStreamFromSlug, isAcademicStream, isMissingStreamColumnError } from "@/lib/streams";

export async function GET() {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  const { admin } = check.context;
  const [usersResult, subjectsResult, examsResult, questionsResult] = await Promise.all([
    admin
      .from("users")
      .select("id, telegram_id, display_name, username, is_suspended, created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .limit(200),
    admin.from("subjects").select("id, name, slug, description, stream, image_url").order("name"),
    admin.from("exams").select("id, name, year, month, duration_minutes").order("year", { ascending: false }).order("month", { ascending: false }),
    admin.from("questions").select("id", { count: "exact", head: true }),
  ]);

  let streamColumnReady = true;
  let subjectRows: { id: string; name: string; slug: string; description: string | null; stream: string }[] = [];

  if (subjectsResult.error) {
    if (!isMissingStreamColumnError(subjectsResult.error)) {
      return NextResponse.json(
        { error: "Admin dashboard data could not be loaded." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    streamColumnReady = false;
    const fallback = await admin.from("subjects").select("id, name, slug, description").order("name");
    if (fallback.error) {
      return NextResponse.json(
        { error: "Admin dashboard data could not be loaded." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    subjectRows = (fallback.data ?? []).map((row) => ({ ...row, stream: inferStreamFromSlug(row.slug) }));
  } else {
    subjectRows = (subjectsResult.data ?? []).map((row) => ({
      ...row,
      stream: isAcademicStream(row.stream) ? row.stream : inferStreamFromSlug(row.slug),
    }));
  }

  if (usersResult.error || examsResult.error || questionsResult.error) {
    return NextResponse.json(
      { error: "Admin dashboard data could not be loaded." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const questionCounts = new Map<string, number>();
  for (let offset = 0; ; offset += 1_000) {
    const q = await admin.from("questions").select("subject_id").order("id").range(offset, offset + 999);
    if (q.error) break;
    const data = q.data ?? [];
    for (const row of data) {
      questionCounts.set(row.subject_id, (questionCounts.get(row.subject_id) ?? 0) + 1);
    }
    if (data.length < 1_000) break;
  }

  const usersList = usersResult.data ?? [];
  const activeAccessByUser = new Map<string, { plan_name: string; expires_at: string; stream: string }>();
  if (usersList.length > 0) {
    const subsRes = await admin
      .from("subscription_requests")
      .select("user_id, plan_name, stream, expires_at")
      .in("user_id", usersList.map((u) => u.id))
      .eq("status", "approved")
      .gt("expires_at", new Date().toISOString())
      .order("expires_at", { ascending: false });
    if (!subsRes.error) {
      for (const row of subsRes.data ?? []) {
        if (row.expires_at && !activeAccessByUser.has(row.user_id)) {
          activeAccessByUser.set(row.user_id, {
            plan_name: row.plan_name,
            expires_at: row.expires_at,
            stream: isAcademicStream(row.stream) ? row.stream : "both",
          });
        }
      }
    }
  }

  const plans = await loadLiveSubscriptionPlans(admin);

  return NextResponse.json(
    {
      users: usersList.map((u) => ({
        ...u,
        active_plan: activeAccessByUser.get(u.id)?.plan_name ?? null,
        active_stream: activeAccessByUser.get(u.id)?.stream ?? null,
        access_expires_at: activeAccessByUser.get(u.id)?.expires_at ?? null,
      })),
      totalUsers: usersResult.count ?? 0,
      subjects: subjectRows.map((subject) => ({
        ...subject,
        questionCount: questionCounts.get(subject.id) ?? 0,
      })),
      exams: examsResult.data ?? [],
      plans,
      totalQuestions: questionsResult.count ?? 0,
      streamColumnReady,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
