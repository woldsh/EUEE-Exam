import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";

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
    admin.from("subjects").select("id, name, slug").order("name"),
    admin.from("exams").select("id, name, year, month").order("year", { ascending: false }).order("month", { ascending: false }),
    admin.from("questions").select("id", { count: "exact", head: true }),
  ]);

  if (usersResult.error || subjectsResult.error || examsResult.error || questionsResult.error) {
    return NextResponse.json({ error: "Admin dashboard data could not be loaded." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }

  return NextResponse.json(
    {
      users: usersResult.data ?? [],
      totalUsers: usersResult.count ?? 0,
      subjects: subjectsResult.data ?? [],
      exams: examsResult.data ?? [],
      totalQuestions: questionsResult.count ?? 0,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
