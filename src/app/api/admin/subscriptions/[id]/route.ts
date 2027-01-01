import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";
import { getPlanByCode, isMissingSubscriptionTableError } from "@/lib/subscriptions";
import { isAcademicStream } from "@/lib/streams";
import type { AcademicStream } from "@/lib/supabase/database.types";
import { notifyStudentPaymentDecision, processSubscriptionDecision } from "@/lib/telegram-payments";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  const { id } = await params;
  if (!UUID_PATTERN.test(id)) {
    return NextResponse.json({ error: "Invalid subscription request ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (!isRecord(body)) {
    return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
  }

  const action = body.action;
  const adminNote = typeof body.adminNote === "string" ? body.adminNote.trim().slice(0, 300) || null : null;

  if (action === "approve" || action === "reject") {
    const result = await processSubscriptionDecision(check.context.admin, {
      requestId: id,
      action,
      reviewerUserId: check.context.userId,
      adminNote,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ request: result.request }, { headers: { "Cache-Control": "no-store" } });
  }

  const { admin, userId: adminUserId } = check.context;

  if (action === "revoke") {
    const { data: existing, error: fetchError } = await admin
      .from("subscription_requests")
      .select("id, user_id, plan_name")
      .eq("id", id)
      .maybeSingle();

    if (fetchError) {
      if (isMissingSubscriptionTableError(fetchError)) {
        return NextResponse.json({ error: "Run the subscriptions database migration first." }, { status: 503 });
      }
      return NextResponse.json({ error: "Could not check subscription record." }, { status: 503 });
    }
    if (!existing) {
      return NextResponse.json({ error: "Subscription request not found." }, { status: 404 });
    }

    const now = new Date().toISOString();
    const { data, error } = await admin
      .from("subscription_requests")
      .update({
        status: "rejected",
        admin_note: adminNote ?? "Access revoked by admin",
        reviewed_by: adminUserId,
        reviewed_at: now,
        expires_at: null,
      })
      .eq("id", id)
      .select("id, status, plan_name, expires_at, reviewed_at, admin_note")
      .single();

    if (error || !data) {
      return NextResponse.json({ error: "Could not revoke access." }, { status: 503 });
    }

    const { data: student } = await admin
      .from("users")
      .select("telegram_id")
      .eq("id", existing.user_id)
      .maybeSingle();

    await notifyStudentPaymentDecision({
      admin,
      studentUserId: existing.user_id,
      eventKey: `payment-decision:${id}:revoked`,
      studentTelegramId: student?.telegram_id,
      action: "reject",
      planName: existing.plan_name,
      adminNote: adminNote ?? "Your access was revoked by an admin.",
    });

    return NextResponse.json({ request: data }, { headers: { "Cache-Control": "no-store" } });
  }

  if (action === "update") {
    const plan = body.planCode !== undefined ? getPlanByCode(body.planCode) : null;
    if (body.planCode !== undefined && !plan) {
      return NextResponse.json({ error: "Invalid planCode." }, { status: 400 });
    }

    let parsedExpiry: Date | null = null;
    if (typeof body.expiresAt === "string" && body.expiresAt.trim()) {
      const raw = body.expiresAt.trim();
      const candidate = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T23:59:59.000Z`) : new Date(raw);
      if (Number.isNaN(candidate.getTime())) {
        return NextResponse.json({ error: "Invalid expiry date." }, { status: 400 });
      }
      parsedExpiry = candidate;
    } else if (plan) {
      parsedExpiry = new Date(Date.now() + plan.durationDays * 24 * 60 * 60 * 1000);
    }

    if (body.stream !== undefined && !isAcademicStream(body.stream)) {
      return NextResponse.json({ error: "Invalid stream. Use natural-science, social-science, or both." }, { status: 400 });
    }

    const now = new Date().toISOString();
    const updates: {
      status: "approved";
      reviewed_by: string;
      reviewed_at: string;
      stream?: AcademicStream;
      plan_code?: "monthly" | "quarterly" | "yearly";
      plan_name?: string;
      amount_etb?: number;
      duration_days?: number;
      expires_at?: string;
      admin_note?: string | null;
    } = {
      status: "approved",
      reviewed_by: adminUserId,
      reviewed_at: now,
    };

    if (body.stream !== undefined && isAcademicStream(body.stream)) {
      updates.stream = body.stream;
    }
    if (plan) {
      updates.plan_code = plan.code;
      updates.plan_name = plan.name;
      updates.amount_etb = plan.amountEtb;
      updates.duration_days = plan.durationDays;
    }
    if (parsedExpiry) {
      updates.expires_at = parsedExpiry.toISOString();
    }
    if (adminNote !== null) {
      updates.admin_note = adminNote;
    }

    const { data, error } = await admin
      .from("subscription_requests")
      .update(updates)
      .eq("id", id)
      .select("id, user_id, stream, status, plan_code, plan_name, amount_etb, expires_at, reviewed_at, admin_note")
      .maybeSingle();

    if (error) {
      if (isMissingSubscriptionTableError(error)) {
        return NextResponse.json({ error: "Run the subscriptions database migration first." }, { status: 503 });
      }
      return NextResponse.json({ error: "Could not update subscription access." }, { status: 503 });
    }
    if (!data) {
      return NextResponse.json({ error: "Subscription request not found." }, { status: 404 });
    }

    return NextResponse.json({ request: data }, { headers: { "Cache-Control": "no-store" } });
  }

  return NextResponse.json(
    { error: "action must be 'approve', 'reject', 'revoke', or 'update'." },
    { status: 400 },
  );
}
