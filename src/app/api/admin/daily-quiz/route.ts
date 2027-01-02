import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";
import { postDailyQuizToChannel } from "@/lib/daily-quiz";

export async function GET() {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  const { data, error } = await check.context.admin
    .from("daily_quiz_posts")
    .select("id, question_id, channel_username, telegram_message_id, posted_at")
    .order("posted_at", { ascending: false })
    .limit(20);

  if (error) {
    return NextResponse.json({ posts: [], channel: process.env.TELEGRAM_CHANNEL_USERNAME || "@EUEEExam" });
  }

  return NextResponse.json({
    posts: data ?? [],
    channel: process.env.TELEGRAM_CHANNEL_USERNAME || "@EUEEExam",
  });
}

export async function POST(request: Request) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  let body: { channelUsername?: string; subjectSlug?: string } = {};
  try {
    body = (await request.json().catch(() => ({}))) as { channelUsername?: string; subjectSlug?: string };
  } catch {
    body = {};
  }

  try {
    const result = await postDailyQuizToChannel(check.context.admin, {
      channelUsername: body.channelUsername,
      subjectSlug: body.subjectSlug,
    });
    return NextResponse.json({ posted: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not post quiz poll to channel." },
      { status: 503 },
    );
  }
}
