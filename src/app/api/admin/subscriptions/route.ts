import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";
import { isMissingSubscriptionTableError } from "@/lib/subscriptions";

export async function GET() {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  const { admin } = check.context;
  const { data: requests, error } = await admin
    .from("subscription_requests")
    .select(
      "id, user_id, subject_id, stream, plan_code, plan_name, amount_etb, duration_days, payment_method, transaction_reference, status, admin_note, reviewed_at, starts_at, expires_at, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    if (isMissingSubscriptionTableError(error)) {
      return NextResponse.json(
        { requests: [], tableReady: false },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json({ error: "Subscription requests could not be loaded." }, { status: 503 });
  }

  const rows = requests ?? [];
  const userIds = [...new Set(rows.map((row) => row.user_id))];
  const subjectIds = [...new Set(rows.flatMap((row) => (row.subject_id ? [row.subject_id] : [])))];

  const requestIds = rows.map((row) => row.id);
  const [usersRes, subjectsRes, receiptsRes, auditRes] = await Promise.all([
    userIds.length
      ? admin.from("users").select("id, display_name, username, telegram_id").in("id", userIds)
      : Promise.resolve({ data: [], error: null }),
    subjectIds.length
      ? admin.from("subjects").select("id, name, slug").in("id", subjectIds)
      : Promise.resolve({ data: [], error: null }),
    admin
      .from("payment_receipts")
      .select("subscription_request_id, receipt_number")
      .in("subscription_request_id", requestIds),
    admin
      .from("subscription_request_audit")
      .select("subscription_request_id, event_type, created_at")
      .in("subscription_request_id", requestIds)
      .order("created_at", { ascending: false }),
  ]);

  const usersById = new Map((usersRes.data ?? []).map((u) => [u.id, u]));
  const subjectsById = new Map((subjectsRes.data ?? []).map((s) => [s.id, s]));
  const receiptByRequestId = new Map(
    (receiptsRes.data ?? []).map((receipt) => [receipt.subscription_request_id, receipt.receipt_number]),
  );
  const auditByRequestId = new Map<string, { eventType: string; createdAt: string }[]>();
  for (const event of auditRes.data ?? []) {
    const events = auditByRequestId.get(event.subscription_request_id) ?? [];
    events.push({ eventType: event.event_type, createdAt: event.created_at });
    auditByRequestId.set(event.subscription_request_id, events);
  }
  if (receiptsRes.error && !isMissingSubscriptionTableError(receiptsRes.error)) {
    console.error("Could not load payment receipts for admin:", receiptsRes.error.message);
  }
  if (auditRes.error && !isMissingSubscriptionTableError(auditRes.error)) {
    console.error("Could not load payment audit history for admin:", auditRes.error.message);
  }

  const enriched = rows.map((row) => {
    const student = usersById.get(row.user_id);
    const subject = row.subject_id ? subjectsById.get(row.subject_id) : null;
    return {
      ...row,
      student_name: student?.display_name || "Student",
      student_username: student?.username ?? null,
      student_telegram_id: student?.telegram_id ?? null,
      course_name: subject?.name ?? null,
      receipt_number: receiptByRequestId.get(row.id) ?? null,
      audit_events: auditByRequestId.get(row.id) ?? [],
    };
  });

  return NextResponse.json(
    { requests: enriched, tableReady: true },
    { headers: { "Cache-Control": "no-store" } },
  );
}
