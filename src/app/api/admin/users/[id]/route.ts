import { NextResponse } from "next/server";
import { isTelegramAdmin, requireAdmin } from "@/lib/auth/require-admin";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  const { id } = await params;
  if (!UUID_PATTERN.test(id)) return NextResponse.json({ error: "Invalid user ID." }, { status: 400 });

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  if (typeof body !== "object" || body === null || typeof (body as { is_suspended?: unknown }).is_suspended !== "boolean") {
    return NextResponse.json({ error: "is_suspended must be true or false." }, { status: 400 });
  }
  const isSuspended = (body as { is_suspended: boolean }).is_suspended;
  if (id === check.context.userId) return NextResponse.json({ error: "You cannot suspend your own admin account." }, { status: 400 });

  const { data: target, error: targetError } = await check.context.admin
    .from("users")
    .select("id, telegram_id")
    .eq("id", id)
    .maybeSingle();
  if (targetError || !target) return NextResponse.json({ error: "Student account not found." }, { status: 404 });
  if (isTelegramAdmin(target.telegram_id)) {
    return NextResponse.json({ error: "Admin accounts cannot be suspended here." }, { status: 400 });
  }

  const { error } = await check.context.admin.from("users").update({ is_suspended: isSuspended }).eq("id", id);
  if (error) return NextResponse.json({ error: "Student account could not be updated." }, { status: 503 });
  return NextResponse.json({ id, is_suspended: isSuspended }, { headers: { "Cache-Control": "no-store" } });
}
