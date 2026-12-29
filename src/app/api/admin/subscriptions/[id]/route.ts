import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";
import { isMissingSubscriptionTableError } from "@/lib/subscriptions";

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

  if (!isRecord(body) || (body.action !== "approve" && body.action !== "reject")) {
    return NextResponse.json({ error: "action must be 'approve' or 'reject'." }, { status: 400 });
  }

  const adminNote = typeof body.adminNote === "string" ? body.adminNote.trim().slice(0, 300) || null : null;
  const { admin, userId: adminUserId } = check.context;

  const { data: existing, error: fetchError } = await admin
    .from("subscription_requests")
    .select("id, user_id, duration_days, status")
    .eq("id", id)
    .maybeSingle();

  if (fetchError) {
    if (isMissingSubscriptionTableError(fetchError)) {
      return NextResponse.json(
        { error: "Run the subscriptions database migration first." },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: "Subscription request could not be checked." }, { status: 503 });
  }
  if (!existing) {
    return NextResponse.json({ error: "Subscription request not found." }, { status: 404 });
  }

  const now = new Date();

  if (body.action === "reject") {
    const { data, error } = await admin
      .from("subscription_requests")
      .update({
        status: "rejected",
        admin_note: adminNote,
        reviewed_by: adminUserId,
        reviewed_at: now.toISOString(),
        expires_at: null,
      })
      .eq("id", id)
      .select("id, status, admin_note, reviewed_at")
      .single();
    if (error) {
      return NextResponse.json({ error: "Could not reject this request." }, { status: 503 });
    }
    return NextResponse.json({ request: data }, { headers: { "Cache-Control": "no-store" } });
  }

  // Approve: extend from the student's current active expiration if they are upgrading/renewing!
  let startFrom = now;
  const { data: activeSub } = await admin
    .from("subscription_requests")
    .select("expires_at")
    .eq("user_id", existing.user_id)
    .eq("status", "approved")
    .gt("expires_at", now.toISOString())
    .order("expires_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (activeSub?.expires_at) {
    const activeEnd = new Date(activeSub.expires_at);
    if (activeEnd > now) startFrom = activeEnd;
  }

  const expiresAt = new Date(startFrom.getTime() + existing.duration_days * 24 * 60 * 60 * 1000);

  const { data, error } = await admin
    .from("subscription_requests")
    .update({
      status: "approved",
      admin_note: adminNote,
      reviewed_by: adminUserId,
      reviewed_at: now.toISOString(),
      starts_at: now.toISOString(),
      expires_at: expiresAt.toISOString(),
    })
    .eq("id", id)
    .select("id, status, starts_at, expires_at, reviewed_at")
    .single();

  if (error) {
    return NextResponse.json({ error: "Could not approve this payment." }, { status: 503 });
  }

  return NextResponse.json({ request: data }, { headers: { "Cache-Control": "no-store" } });
}
