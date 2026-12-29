import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { getUserAccessStatus } from "@/lib/subscription-access";
import { isMissingSubscriptionsTableError } from "@/lib/subscriptions";

export async function GET() {
  const check = await requireUser();
  if (!check.ok) return check.response;

  const { userId, admin } = check.context;
  const access = await getUserAccessStatus(userId, admin);

  const { data: requests, error } = await admin
    .from("subscriptions")
    .select("id, plan_id, amount_etb, duration_days, payment_method, transaction_reference, status, admin_note, expires_at, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(10);

  if (error && !isMissingSubscriptionsTableError(error)) {
    return NextResponse.json({ error: "Could not load subscription status." }, { status: 503 });
  }

  return NextResponse.json(
    {
      access,
      requests: error ? [] : requests ?? [],
      tableReady: !error,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
