import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";
import { processSubscriptionDecision } from "@/lib/telegram-payments";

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

  const adminNote = typeof body.adminNote === "string" ? body.adminNote : null;
  const result = await processSubscriptionDecision(check.context.admin, {
    requestId: id,
    action: body.action,
    reviewerUserId: check.context.userId,
    adminNote,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({ request: result.request }, { headers: { "Cache-Control": "no-store" } });
}
