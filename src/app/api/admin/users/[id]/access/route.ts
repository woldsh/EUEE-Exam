import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";
import { getPlanByCode, isMissingSubscriptionTableError } from "@/lib/subscriptions";
import { isAcademicStream } from "@/lib/streams";
import type { AcademicStream } from "@/lib/supabase/database.types";
import { notifyStudentPaymentDecision } from "@/lib/telegram-payments";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Allows an admin to grant, extend, edit (custom expiry/plan), or revoke full access
 * directly for any student.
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

  const { data: student } = await admin
    .from("users")
    .select("id, telegram_id")
    .eq("id", targetUserId)
    .maybeSingle();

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

    await notifyStudentPaymentDecision({
      admin,
      studentUserId: student?.id,
      eventKey: `admin-access:revoked:${targetUserId}:${Date.now()}`,
      studentTelegramId: student?.telegram_id,
      action: "reject",
      planName: "Full Access",
      adminNote: "Your full access was revoked by an admin.",
    });

    return NextResponse.json({ revoked: true }, { headers: { "Cache-Control": "no-store" } });
  }

  const plan = getPlanByCode(body.planCode ?? "monthly");
  if (!plan) {
    return NextResponse.json({ error: "Invalid planCode. Use monthly, quarterly, or yearly." }, { status: 400 });
  }
  const targetStream: AcademicStream = isAcademicStream(body.stream) ? body.stream : "both";

  // Edit existing active access (set exact plan &/or custom expiry date without stacking days).
  if (body.action === "set") {
    let targetExpiry: Date;
    if (typeof body.expiresAt === "string" && body.expiresAt.trim()) {
      const raw = body.expiresAt.trim();
      const candidate = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T23:59:59.000Z`) : new Date(raw);
      if (Number.isNaN(candidate.getTime())) {
        return NextResponse.json({ error: "Invalid expiry date." }, { status: 400 });
      }
      targetExpiry = candidate;
    } else {
      targetExpiry = new Date(now.getTime() + plan.durationDays * 24 * 60 * 60 * 1000);
    }

    const { data: activeSub } = await admin
      .from("subscription_requests")
      .select("id")
      .eq("user_id", targetUserId)
      .eq("status", "approved")
      .gt("expires_at", now.toISOString())
      .order("expires_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (activeSub?.id) {
      const { data, error } = await admin
        .from("subscription_requests")
        .update({
          stream: targetStream,
          plan_code: plan.code,
          plan_name: plan.name,
          amount_etb: plan.amountEtb,
          duration_days: plan.durationDays,
          expires_at: targetExpiry.toISOString(),
          reviewed_by: adminUserId,
          reviewed_at: now.toISOString(),
          admin_note: "Access edited by admin",
        })
        .eq("id", activeSub.id)
        .select("id, stream, plan_name, expires_at")
        .single();

      if (error) {
        return NextResponse.json({ error: "Could not update student access." }, { status: 503 });
      }
      return NextResponse.json({ updated: data }, { headers: { "Cache-Control": "no-store" } });
    }

    const { data, error } = await admin
      .from("subscription_requests")
      .insert({
        user_id: targetUserId,
        subject_id: null,
        stream: targetStream,
        plan_code: plan.code,
        plan_name: plan.name,
        amount_etb: plan.amountEtb,
        duration_days: plan.durationDays,
        payment_method: "telebirr",
        transaction_reference: `ADMIN-SET-${Date.now()}-${targetUserId.slice(0, 6)}`,
        status: "approved",
        admin_note: "Access set directly by admin",
        reviewed_by: adminUserId,
        reviewed_at: now.toISOString(),
        starts_at: now.toISOString(),
        expires_at: targetExpiry.toISOString(),
      })
      .select("id, stream, plan_name, expires_at")
      .single();

    if (error) {
      return NextResponse.json({ error: "Could not set student access." }, { status: 503 });
    }
    return NextResponse.json({ updated: data }, { status: 201, headers: { "Cache-Control": "no-store" } });
  }

  // Default: grant or extend access (stacks onto current active expiry date).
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
      stream: targetStream,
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
    .select("id, stream, plan_name, expires_at")
    .single();

  if (error) {
    if (isMissingSubscriptionTableError(error)) {
      return NextResponse.json({ error: "Run the subscriptions database migration first." }, { status: 503 });
    }
    return NextResponse.json({ error: "Could not grant full access." }, { status: 503 });
  }

  await notifyStudentPaymentDecision({
    admin,
    studentUserId: targetUserId,
    eventKey: `admin-access:granted:${data.id}`,
    studentTelegramId: student?.telegram_id,
    action: "approve",
    planName: plan.name,
    stream: targetStream,
    expiresAt: data.expires_at,
  });

  return NextResponse.json({ granted: data }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
