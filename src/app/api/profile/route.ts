import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { getUserAccessStatus } from "@/lib/subscriptions-server";

const BOT_USERNAME = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, "") || "EUEE_ExamBot";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function GET() {
  const check = await requireUser();
  if (!check.ok) return check.response;

  const { admin, userId } = check.context;

  const [profileRes, access, attemptsRes, answersRes, invitedRes, earningsRes, withdrawalsRes] =
    await Promise.all([
      admin
        .from("users")
        .select("id, telegram_id, display_name, username, created_at")
        .eq("id", userId)
        .maybeSingle(),
      getUserAccessStatus(admin, userId),
      admin
        .from("exam_attempts")
        .select("id, subject_id, attempt_type, status, total_questions, score, started_at, completed_at")
        .eq("user_id", userId)
        .order("started_at", { ascending: false })
        .limit(20),
      admin
        .from("attempt_answers")
        .select("is_correct")
        .eq("user_id", userId)
        .not("selected_answer", "is", null),
      admin
        .from("users")
        .select("id", { count: "exact", head: true })
        .eq("referred_by", userId),
      admin
        .from("referral_earnings")
        .select("amount_etb")
        .eq("referrer_id", userId),
      admin
        .from("withdrawal_requests")
        .select("id, wallet, amount_etb, payout_method, account_details, status, admin_note, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(25),
    ]);

  if (profileRes.error || !profileRes.data) {
    return NextResponse.json({ error: "Profile could not be loaded." }, { status: 503 });
  }

  const profile = profileRes.data;
  const attempts = attemptsRes.error ? [] : attemptsRes.data ?? [];
  const subjectIds = [...new Set(attempts.flatMap((a) => (a.subject_id ? [a.subject_id] : [])))];
  const subjectNameById = new Map<string, string>();
  if (subjectIds.length > 0) {
    const subjectsRes = await admin.from("subjects").select("id, name").in("id", subjectIds);
    for (const s of subjectsRes.data ?? []) subjectNameById.set(s.id, s.name);
  }

  const answerRows = answersRes.error ? [] : answersRes.data ?? [];
  const answeredTotal = answerRows.length;
  const correctTotal = answerRows.filter((a) => a.is_correct === true).length;
  const accuracy = answeredTotal > 0 ? Math.round((correctTotal / answeredTotal) * 100) : 0;

  const completedAttempts = attempts.filter((a) => a.status === "completed");
  const scores = completedAttempts.flatMap((a) => (typeof a.score === "number" ? [a.score] : []));
  const bestScore = scores.length > 0 ? Math.round(Math.max(...scores)) : null;

  const invitedCount = invitedRes.error ? 0 : invitedRes.count ?? 0;
  const totalEarned = earningsRes.error
    ? 0
    : (earningsRes.data ?? []).reduce((sum, row) => sum + Number(row.amount_etb || 0), 0);

  const withdrawals = withdrawalsRes.error ? [] : withdrawalsRes.data ?? [];
  const committedWithdrawals = withdrawals
    .filter((w) => w.status === "pending" || w.status === "paid")
    .reduce((sum, w) => sum + Number(w.amount_etb || 0), 0);
  const availableBalance = Math.max(0, Number((totalEarned - committedWithdrawals).toFixed(2)));

  return NextResponse.json(
    {
      profile: {
        id: profile.id,
        telegramId: profile.telegram_id,
        displayName: profile.display_name || "Student",
        username: profile.username,
        memberSince: profile.created_at,
        isAdmin: access.isAdmin,
      },
      access,
      stats: {
        completedSessions: completedAttempts.length,
        answeredQuestions: answeredTotal,
        correctAnswers: correctTotal,
        accuracy,
        bestScore,
      },
      examHistory: attempts.slice(0, 10).map((a) => ({
        id: a.id,
        courseName: a.subject_id ? subjectNameById.get(a.subject_id) ?? "Course" : "Exam",
        attemptType: a.attempt_type,
        status: a.status,
        totalQuestions: a.total_questions,
        score: typeof a.score === "number" ? Math.round(a.score) : null,
        startedAt: a.started_at,
        completedAt: a.completed_at,
      })),
      referral: {
        inviteLink: `https://t.me/${BOT_USERNAME}?start=ref_${profile.telegram_id}`,
        invitedUsers: invitedCount,
        totalEarned: Number(totalEarned.toFixed(2)),
        availableBalance,
        minWithdrawal: 50,
        commissionPercent: 15,
        tableReady: !earningsRes.error && !withdrawalsRes.error,
      },
      withdrawals: withdrawals.map((w) => ({
        id: w.id,
        wallet: w.wallet,
        amountEtb: Number(w.amount_etb),
        payoutMethod: w.payout_method,
        accountDetails: w.account_details,
        status: w.status,
        createdAt: w.created_at,
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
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

  if (!isRecord(body) || typeof body.displayName !== "string") {
    return NextResponse.json({ error: "displayName is required." }, { status: 400 });
  }

  const displayName = body.displayName.trim();
  if (displayName.length < 2 || displayName.length > 60) {
    return NextResponse.json({ error: "Name must be between 2 and 60 characters." }, { status: 400 });
  }

  const { data, error } = await check.context.admin
    .from("users")
    .update({ display_name: displayName })
    .eq("id", check.context.userId)
    .select("display_name")
    .single();

  if (error || !data) {
    return NextResponse.json({ error: "Could not update your name." }, { status: 503 });
  }

  return NextResponse.json({ displayName: data.display_name }, { headers: { "Cache-Control": "no-store" } });
}
