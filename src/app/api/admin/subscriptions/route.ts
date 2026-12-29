import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";
import { isMissingSubscriptionsTableError } from "@/lib/subscriptions";

export async function GET() {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  const { admin } = check.context;
  const { data: subs, error } = await admin
    .from("subscriptions")
    .select("id, user_id, subject_id, plan_id, amount_etb, duration_days, payment_method, transaction_reference, status, admin_note, approved_at, expires_at, created_at")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    if (isMissingSubscriptionsTableError(error)) {
      return NextResponse.json(
        { subscriptions: [], tableReady: false },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json({ error: "Subscriptions could not be loaded." }, { status: 503 });
  }

  const rows = subs ?? [];
  const userIds = [...new Set(rows.map((r) => r.user_id))];
  const subjectIds = [...new Set(rows.flatMap((r) => (r.subject_id ? [r.subject_id] : [])))];

  const [usersRes, subjectsRes] = await Promise.all([
    userIds.length
      ? admin.from("users").select("id, display_name, username, telegram_id").in("id", userIds)
      : Promise.resolve({ data: [] as { id: string; display_name: string | null; username: string | null; telegram_id: string }[] }),
    subjectIds.length
      ? admin.from("subjects").select("id, name, slug").in("id", subjectIds)
      : Promise.resolve({ data: [] as { id: string; name: string; slug: string }[] }),
  ]);

  const userById = new Map((usersRes.data ?? []).map((u) => [u.id, u]));
  const subjectById = new Map((subjectsRes.data ?? []).map((s) => [s.id, s]));

  return NextResponse.json(
    {
      subscriptions: rows.map((row) => ({
        ...row,
        user: userById.get(row.user_id) ?? null,
        subject: row.subject_id ? subjectById.get(row.subject_id) ?? null : null,
      })),
      tableReady: true,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
