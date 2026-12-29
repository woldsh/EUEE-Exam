import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";
import { getPlanByCode, isMissingSubscriptionTableError } from "@/lib/subscriptions";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Allows an admin to directly grant/upgrade full access to a student
 * (or revoke active access) without waiting for a payment receipt.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  const { id: targetUserId } = await params;
  if (!UUID_PATTERN.test(targetUserId)) {
    return NextResponse.json({ error: "Invalid student ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (!isRecord(body)) {
    return NextResponse.json({ error: "Invalid access payload." }, { status: 400 });
  }

  const { admin, userId: adminUserId } = check.context;
  const now = new Date();

  if (body.action === "revoke") {
    const { error } = await admin
      .from("subscription_requests")
      .update({
        status: "rejected",
        admin_note: "Access revoked by admin",
        reviewed_by: adminUserId,
        reviewed_at: now.toISOString(),
        expires_at: null,
      })
      .eq("user_id", targetUserId)
      .eq("status", "approved")
      .gt("expires_at", now.toISOString());

    if (error) {
      if (isMissingSubscriptionTableError(error)) {
        return NextResponse.json({ error: "Run the subscriptions database migration first." }, { status: 503 });
      }
      return NextResponse.json({ error: "Could not revoke access." }, { status: 503 });
    }
    return NextResponse.json({ revoked: true }, { headers: { "Cache-Control": "no-store" } });
  }

  const plan = getPlanByCode(body.planCode ?? "monthly");
  if (!plan) {
    return NextResponse.json({ error: "Invalid planCode. Use monthly, quarterly, or yearly." }, { status: 400 });
  }

  let startFrom = now;
  const { data: activeSub } = await admin
    .from("subscription_requests")
    .select("expires_at")
    .eq("user_id", targetUserId)
    .eq("status", "approved")
    .gt("expires_at", now.toISOString())
    .order("expires_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (activeSub?.expires_at) {
    const existingEnd = new Date(activeSub.expires_at);
    if (existingEnd > now) startFrom = existingEnd;
  }

  const expiresAt = new Date(startFrom.getTime() + plan.durationDays * 24 * 60 * 60 * 1000);
  const reference = `ADMIN-GRANT-${Date.now()}-${targetUserId.slice(0, 6)}`;

  const { data, error } = await admin
    .from("subscription_requests")
    .insert({
      user_id: targetUserId,
      subject_id: null,
      plan_code: plan.code,
      plan_name: plan.name,
      amount_etb: plan.amountEtb,
      duration_days: plan.durationDays,
      payment_method: "telebirr",
      transaction_reference: reference,
      status: "approved",
      admin_note: "Granted directly by admin",
      reviewed_by: adminUserId,
      reviewed_at: now.toISOString(),
      starts_at: now.toISOString(),
      expires_at: expiresAt.toISOString(),
    })
    .select("id, plan_name, expires_at")
    .single();

  if (error) {
    if (isMissingSubscriptionTableError(error)) {
      return NextResponse.json({ error: "Run the subscriptions database migration first." }, { status: 503 });
    }
    return NextResponse.json({ error: "Could not grant full access." }, { status: 503 });
  }

  return NextResponse.json({ granted: data }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
