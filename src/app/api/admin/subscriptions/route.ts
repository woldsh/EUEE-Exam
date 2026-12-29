import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";
import { getPlanById, isMissingSubscriptionsTableError, isPlanId } from "@/lib/subscriptions";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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

/**
 * Allows an admin to manually grant subscription access directly to any student.
 */
export async function POST(request: Request) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
  }
  const { userId, planId } = body as { userId?: unknown; planId?: unknown };
  if (typeof userId !== "string" || !UUID_PATTERN.test(userId)) {
    return NextResponse.json({ error: "Valid userId is required." }, { status: 400 });
  }
  if (!isPlanId(planId)) {
    return NextResponse.json({ error: "planId must be monthly, quarterly, or yearly." }, { status: 400 });
  }
  const plan = getPlanById(planId)!;

  const now = new Date();
  const expiresAt = new Date(now.getTime() + plan.durationDays * 24 * 60 * 60 * 1000);
  const manualRef = `ADMIN-${Date.now()}-${userId.slice(0, 6).toUpperCase()}`;

  const { data, error } = await check.context.admin
    .from("subscriptions")
    .insert({
      user_id: userId,
      plan_id: plan.id,
      amount_etb: plan.priceEtb,
      duration_days: plan.durationDays,
      payment_method: "telebirr",
      transaction_reference: manualRef,
      status: "approved",
      approved_by: check.context.userId,
      approved_at: now.toISOString(),
      expires_at: expiresAt.toISOString(),
      admin_note: "Granted manually by admin",
    })
    .select("id, user_id, plan_id, status, expires_at")
    .single();

  if (error) {
    if (isMissingSubscriptionsTableError(error)) {
      return NextResponse.json(
        { error: "Run npx supabase db push --remote to create the subscriptions table first." },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: "Could not grant access." }, { status: 503 });
  }

  return NextResponse.json({ subscription: data }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
