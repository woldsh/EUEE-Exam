import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) return NextResponse.json({ error: "Invalid event ID." }, { status: 400 });

  const { error } = await check.context.admin.from("mock_exam_events").delete().eq("id", id);
  if (error) return NextResponse.json({ error: "Could not delete mock exam." }, { status: 503 });
  return NextResponse.json({ deleted: true });
}

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) return NextResponse.json({ error: "Invalid event ID." }, { status: 400 });

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  if (!botToken || !appUrl) {
    return NextResponse.json({ error: "Telegram bot environment is not configured." }, { status: 503 });
  }

  const { admin } = check.context;
  const eventRes = await admin.from("mock_exam_events").select("*").eq("id", id).maybeSingle();
  if (eventRes.error || !eventRes.data) {
    return NextResponse.json({ error: "Mock exam event not found." }, { status: 404 });
  }
  const event = eventRes.data;

  const usersRes = await admin
    .from("users")
    .select("telegram_id")
    .eq("is_suspended", false);

  const recipients = (usersRes.data ?? []).filter((u) => /^\d+$/.test(u.telegram_id));
  const text = [
    `🏆 Live Mock Exam Event: ${event.title}`,
    event.description ? `\n${event.description}` : "",
    `\n🕒 Opens: ${new Date(event.starts_at).toUTCString()}`,
    `🔒 Closes: ${new Date(event.ends_at).toUTCString()}`,
    `⏱ Duration: ${event.duration_minutes} minutes`,
    "\nResults & national ranking unlock when the window closes!",
  ]
    .filter(Boolean)
    .join("\n");

  const replyMarkup = {
    inline_keyboard: [[{ text: "🎯 Join Live Mock Exam", web_app: { url: `${appUrl}/mock-exams/${event.id}` } }]],
  };

  let sent = 0;
  let failed = 0;
  for (let i = 0; i < recipients.length; i += 5) {
    const batch = recipients.slice(i, i + 5);
    await Promise.all(
      batch.map(async (r) => {
        try {
          const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: r.telegram_id, text, reply_markup: replyMarkup }),
            cache: "no-store",
          });
          if (res.ok) sent += 1;
          else failed += 1;
        } catch {
          failed += 1;
        }
      }),
    );
    if (i + 5 < recipients.length) await new Promise((resolve) => setTimeout(resolve, 120));
  }

  await admin.from("mock_exam_events").update({ notified_at: new Date().toISOString() }).eq("id", id);

  return NextResponse.json({ sent, failed, total: recipients.length });
}
