import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  const { id } = await params;
  if (!UUID_PATTERN.test(id)) {
    return NextResponse.json({ error: "Invalid subscription ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
  }

  const { action, adminNote } = body as { action?: unknown; adminNote?: unknown };
  if (action !== "approve" && action !== "reject" && action !== "revoke") {
    return NextResponse.json({ error: "action must be approve, reject, or revoke." }, { status: 400 });
  }

  const { admin, userId } = check.context;
  const { data: existing, error: lookupError } = await admin
    .from("subscriptions")
    .select("id, user_id, duration_days, status")
    .eq("id", id)
    .maybeSingle();

  if (lookupError || !existing) {
    return NextResponse.json({ error: "Subscription request not found." }, { status: 404 });
  }

  const note = typeof adminNote === "string" ? adminNote.trim().slice(0, 300) || null : null;

  if (action === "approve") {
    const now = new Date();
    // If student already has active unexpired access, extend from current expiry!
    const { data: activeRows } = await admin
      .from("subscriptions")
      .select("expires_at")
      .eq("user_id", existing.user_id)
      .eq("status", "approved")
      .gt("expires_at", now.toISOString())
      .order("expires_at", { ascending: false })
      .limit(1);

    const baseTime = activeRows?.[0]?.expires_at
      ? Math.max(now.getTime(), new Date(activeRows[0].expires_at).getTime())
      : now.getTime();
    const expiresAt = new Date(baseTime + existing.duration_days * 24 * 60 * 60 * 1000);

    const { data: updated, error } = await admin
      .from("subscriptions")
      .update({
        status: "approved",
        approved_by: userId,
        approved_at: now.toISOString(),
        expires_at: expiresAt.toISOString(),
        admin_note: note,
      })
      .eq("id", id)
      .select("id, status, approved_at, expires_at")
      .single();

    if (error) return NextResponse.json({ error: "Could not approve subscription." }, { status: 503 });
    return NextResponse.json({ subscription: updated }, { headers: { "Cache-Control": "no-store" } });
  }

  // reject or revoke
  const { data: updated, error } = await admin
    .from("subscriptions")
    .update({
      status: "rejected",
      approved_by: userId,
      expires_at: null,
      admin_note: note ?? (action === "revoke" ? "Access revoked by admin" : null),
    })
    .eq("id", id)
    .select("id, status, expires_at")
    .single();

  if (error) return NextResponse.json({ error: "Could not update subscription." }, { status: 503 });
  return NextResponse.json({ subscription: updated }, { headers: { "Cache-Control": "no-store" } });
}
