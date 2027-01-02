import type { createSupabaseAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

const DEFAULT_CHANNEL = process.env.TELEGRAM_CHANNEL_USERNAME || "@EUEEExam";
const OPTION_MAP: Record<string, number> = { A: 0, B: 1, C: 2, D: 3 };

function truncate(value: string, max: number) {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1)}…`;
}

export async function pickDailyQuizQuestion(admin: AdminClient) {
  const recentRes = await admin
    .from("daily_quiz_posts")
    .select("question_id")
    .order("posted_at", { ascending: false })
    .limit(60);

  const recentIds = new Set((recentRes.data ?? []).map((r) => r.question_id));

  // Grab a batch of concise text questions suitable for Telegram quiz polls (question <= 290, options <= 98 chars)
  const qRes = await admin
    .from("questions")
    .select("id, subject_id, question_text, option_a, option_b, option_c, option_d, correct_answer, explanation, source")
    .is("image_url", null)
    .order("created_at", { ascending: false })
    .limit(200);

  if (qRes.error || !qRes.data?.length) {
    throw new Error("No eligible questions found in the question bank.");
  }

  const eligible = qRes.data.filter(
    (q) =>
      q.question_text.length <= 290 &&
      q.option_a.length <= 98 &&
      q.option_b.length <= 98 &&
      q.option_c.length <= 98 &&
      q.option_d.length <= 98,
  );

  const pool = eligible.length > 0 ? eligible : qRes.data;
  const fresh = pool.filter((q) => !recentIds.has(q.id));
  const candidates = fresh.length > 0 ? fresh : pool;
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];

  const subjectRes = await admin
    .from("subjects")
    .select("name, slug")
    .eq("id", chosen.subject_id)
    .maybeSingle();

  return {
    question: chosen,
    subjectName: subjectRes.data?.name ?? "EUEE",
    subjectSlug: subjectRes.data?.slug ?? null,
  };
}

export async function postDailyQuizToChannel(
  admin: AdminClient,
  options?: { channelUsername?: string; subjectSlug?: string },
) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  if (!botToken) throw new Error("TELEGRAM_BOT_TOKEN is not configured.");

  const channel = options?.channelUsername?.trim() || DEFAULT_CHANNEL;
  const targetChannel = channel.startsWith("@") || /^-?\d+$/.test(channel) ? channel : `@${channel}`;

  const picked = options?.subjectSlug
    ? await (async () => {
        const subRes = await admin.from("subjects").select("id, name, slug").eq("slug", options.subjectSlug!).maybeSingle();
        if (!subRes.data) return pickDailyQuizQuestion(admin);
        const qRes = await admin
          .from("questions")
          .select("id, subject_id, question_text, option_a, option_b, option_c, option_d, correct_answer, explanation, source")
          .eq("subject_id", subRes.data.id)
          .limit(50);
        if (!qRes.data?.length) return pickDailyQuizQuestion(admin);
        const q = qRes.data[Math.floor(Math.random() * qRes.data.length)];
        return { question: q, subjectName: subRes.data.name, subjectSlug: subRes.data.slug };
      })()
    : await pickDailyQuizQuestion(admin);

  const { question, subjectName, subjectSlug } = picked;
  const prefix = `📚 Daily ${subjectName} Quiz\n`;
  const pollQuestion = truncate(`${prefix}${question.question_text}`, 300);
  const pollOptions = [
    truncate(question.option_a, 100),
    truncate(question.option_b, 100),
    truncate(question.option_c, 100),
    truncate(question.option_d, 100),
  ];
  const correctOptionId = OPTION_MAP[question.correct_answer] ?? 0;
  const explanation = question.explanation
    ? truncate(question.explanation, 200)
    : `Answer: ${question.correct_answer}. Practice full ${subjectName} exams in @EUEE_ExamBot!`;

  const openUrl = appUrl
    ? subjectSlug
      ? `${appUrl}/subjects/${subjectSlug}`
      : `${appUrl}/subjects`
    : "https://t.me/EUEE_ExamBot";

  const payload: Record<string, unknown> = {
    chat_id: targetChannel,
    question: pollQuestion,
    options: pollOptions,
    type: "quiz",
    correct_option_id: correctOptionId,
    explanation,
    is_anonymous: true,
    reply_markup: {
      inline_keyboard: [[{ text: "🚀 Practice full exam", url: openUrl }]],
    },
  };

  const res = await fetch(`https://api.telegram.org/bot${botToken}/sendPoll`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
  });

  const body = (await res.json().catch(() => null)) as {
    ok?: boolean;
    description?: string;
    result?: { message_id?: number; poll?: { id?: string } };
  } | null;

  if (!res.ok || !body?.ok) {
    throw new Error(body?.description ?? `Telegram sendPoll failed (HTTP ${res.status}).`);
  }

  await admin
    .from("daily_quiz_posts")
    .insert({
      question_id: question.id,
      channel_username: targetChannel,
      telegram_message_id: body.result?.message_id ?? null,
      poll_id: body.result?.poll?.id ?? null,
    });

  return {
    channel: targetChannel,
    questionId: question.id,
    subjectName,
    messageId: body.result?.message_id ?? null,
    questionPreview: pollQuestion,
  };
}
