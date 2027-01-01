import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";

export async function GET() {
  const check = await requireUser();
  if (!check.ok) return check.response;

  const { data, error } = await check.context.supabase
    .from("notifications")
    .select("id, type, title, message, href, read_at, created_at")
    .eq("user_id", check.context.userId)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) return NextResponse.json({ error: "Notifications could not be loaded." }, { status: 503 });
  return NextResponse.json({ notifications: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: Request) {
  const check = await requireUser();
  if (!check.ok) return check.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid notification update." }, { status: 400 });
  }

  const record = body as Record<string, unknown>;
  const now = new Date().toISOString();
  let query = check.context.supabase
    .from("notifications")
    .update({ read_at: now })
    .eq("user_id", check.context.userId);

  if (record.all === true) {
    query = query.is("read_at", null);
  } else if (typeof record.id === "string" && /^[0-9a-f-]{36}$/i.test(record.id)) {
    query = query.eq("id", record.id);
  } else {
    return NextResponse.json({ error: "A valid notification ID or all=true is required." }, { status: 400 });
  }

  const { error } = await query;
  if (error) return NextResponse.json({ error: "Notification could not be marked as read." }, { status: 503 });
  return NextResponse.json({ updated: true }, { headers: { "Cache-Control": "no-store" } });
}
