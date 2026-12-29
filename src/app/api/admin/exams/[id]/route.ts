import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  const { id } = await params;
  if (!UUID_PATTERN.test(id)) {
    return NextResponse.json({ error: "Invalid exam ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (!isRecord(body)) {
    return NextResponse.json({ error: "Invalid exam payload." }, { status: 400 });
  }

  const updates: { duration_minutes?: number; name?: string } = {};
  if (body.durationMinutes !== undefined) {
    const mins = Number(body.durationMinutes);
    if (!Number.isInteger(mins) || mins < 1 || mins > 600) {
      return NextResponse.json({ error: "Timer must be between 1 and 600 minutes." }, { status: 400 });
    }
    updates.duration_minutes = mins;
  }
  if (body.name !== undefined) {
    if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 120) {
      return NextResponse.json({ error: "Exam name must be 1 to 120 characters." }, { status: 400 });
    }
    updates.name = body.name.trim();
  }

  if (!Object.keys(updates).length) {
    return NextResponse.json({ error: "No valid fields to update." }, { status: 400 });
  }

  const { data, error } = await check.context.admin
    .from("exams")
    .update(updates)
    .eq("id", id)
    .select("id, name, year, month, duration_minutes")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: "Could not update exam timer." }, { status: 503 });
  }
  if (!data) {
    return NextResponse.json({ error: "Exam not found." }, { status: 404 });
  }

  return NextResponse.json({ exam: data }, { headers: { "Cache-Control": "no-store" } });
}
