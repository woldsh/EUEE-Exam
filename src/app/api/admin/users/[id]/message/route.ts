import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  const { id } = await params;
  if (!UUID_PATTERN.test(id)) {
    return NextResponse.json({ error: "Invalid student ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const text = isRecord(body) && typeof body.message === "string" ? body.message.trim() : "";
  if (text.length < 1 || text.length > 2_000) {
    return NextResponse.json({ error: "Message must be between 1 and 2000 characters." }, { status: 400 });
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) {
    return NextResponse.json({ error: "Telegram bot token is not configured." }, { status: 503 });
  }

  const { data: student, error } = await check.context.admin
    .from("users")
    .select("id, display_name, telegram_id")
    .eq("id", id)
    .maybeSingle();

  if (error || !student) {
    return NextResponse.json({ error: "Student account not found." }, { status: 404 });
  }
  if (!/^\d+$/.test(student.telegram_id)) {
    return NextResponse.json({ error: "Student does not have a valid Telegram ID." }, { status: 400 });
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  const payload: Record<string, unknown> = {
    chat_id: student.telegram_id,
    text: `📩 Message from EUEE Exam Admin:\n\n${text}`,
  };
  if (appUrl) {
    payload.reply_markup = {
      inline_keyboard: [[{ text: "🚀 Open EUEE Exam", web_app: { url: `${appUrl}/subjects` } }]],
    };
  }

  const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
  });

  if (!tgRes.ok) {
    const errJson = (await tgRes.json().catch(() => null)) as { description?: string } | null;
    return NextResponse.json(
      { error: `Telegram could not deliver the message${errJson?.description ? `: ${errJson.description}` : "."}` },
      { status: 502 },
    );
  }

  return NextResponse.json({ sent: true }, { headers: { "Cache-Control": "no-store" } });
}
