import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ attemptId: string }> },
) {
  const check = await requireUser();
  if (!check.ok) return check.response;

  const { attemptId } = await params;
  if (!UUID_PATTERN.test(attemptId)) return NextResponse.json({ error: "Invalid practice ID." }, { status: 400 });

  const { data, error } = await check.context.supabase
    .from("exam_attempts")
    .update({ status: "completed", completed_at: new Date().toISOString() })
    .eq("id", attemptId)
    .eq("user_id", check.context.userId)
    .eq("attempt_type", "practice")
    .eq("status", "in_progress")
    .select("id")
    .maybeSingle();
  if (error) return NextResponse.json({ error: "Practice could not be finished." }, { status: 503 });
  if (!data) return NextResponse.json({ error: "Practice session was not found or already finished." }, { status: 404 });

  return NextResponse.json({ completed: true }, { headers: { "Cache-Control": "no-store" } });
}
