import type { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type BackupScope = "all" | "courses" | "exams" | "progress";

export const VALID_BACKUP_SCOPES = new Set<BackupScope>(["all", "courses", "exams", "progress"]);

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

async function fetchAllRows<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  pageSize = 1000,
  maxRows = 50000,
): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const { data, error } = await fetchPage(offset, offset + pageSize - 1);
    if (error) throw new Error(error.message);
    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < pageSize) break;
  }
  return rows;
}

export async function buildBackupPayload(admin: AdminClient, scope: BackupScope) {
  const exportedAt = new Date().toISOString();
  const includeCourses = scope === "all" || scope === "courses";
  const includeExams = scope === "all" || scope === "exams";
  const includeProgress = scope === "all" || scope === "progress";

  const [subjects, topics, exams, questions, users, subscriptions, plans, attempts, answers, referrals, withdrawals] =
    await Promise.all([
      includeCourses || includeExams
        ? fetchAllRows((from, to) =>
            admin.from("subjects").select("id, name, slug, description, stream, image_url, created_at, updated_at").order("name").range(from, to),
          )
        : Promise.resolve([]),
      includeCourses
        ? fetchAllRows((from, to) =>
            admin.from("topics").select("id, subject_id, name, slug, description, created_at, updated_at").order("name").range(from, to),
          )
        : Promise.resolve([]),
      includeExams
        ? fetchAllRows((from, to) =>
            admin.from("exams").select("id, name, year, month, description, duration_minutes, created_at, updated_at").order("year", { ascending: false }).range(from, to),
          )
        : Promise.resolve([]),
      includeExams
        ? fetchAllRows((from, to) =>
            admin
              .from("questions")
              .select(
                "id, subject_id, exam_id, topic_id, question_text, option_a, option_b, option_c, option_d, correct_answer, explanation, image_url, difficulty, source, question_number, created_at, updated_at",
              )
              .order("id")
              .range(from, to),
          )
        : Promise.resolve([]),
      includeProgress
        ? fetchAllRows((from, to) =>
            admin
              .from("users")
              .select("id, telegram_id, display_name, username, locale, is_suspended, referred_by, created_at, updated_at")
              .order("created_at", { ascending: false })
              .range(from, to),
          )
        : Promise.resolve([]),
      includeProgress
        ? fetchAllRows((from, to) =>
            admin
              .from("subscription_requests")
              .select(
                "id, user_id, subject_id, stream, plan_code, plan_name, amount_etb, duration_days, payment_method, transaction_reference, status, admin_note, reviewed_by, reviewed_at, starts_at, expires_at, created_at, updated_at",
              )
              .order("created_at", { ascending: false })
              .range(from, to),
          )
        : Promise.resolve([]),
      includeProgress || includeCourses
        ? fetchAllRows((from, to) =>
            admin
              .from("subscription_plans")
              .select("code, name, duration_label, duration_days, amount_etb, billing_label, badge, sort_order, updated_at")
              .order("sort_order")
              .range(from, to),
          ).catch(() => [])
        : Promise.resolve([]),
      includeProgress
        ? fetchAllRows((from, to) =>
            admin
              .from("exam_attempts")
              .select("id, user_id, subject_id, exam_id, attempt_type, status, total_questions, score, started_at, completed_at, created_at")
              .order("created_at", { ascending: false })
              .range(from, to),
          ).catch(() => [])
        : Promise.resolve([]),
      includeProgress
        ? fetchAllRows((from, to) =>
            admin
              .from("attempt_answers")
              .select("id, attempt_id, user_id, question_id, question_order, selected_answer, is_correct, answered_at")
              .order("id")
              .range(from, to),
            1000,
            25000,
          ).catch(() => [])
        : Promise.resolve([]),
      includeProgress
        ? fetchAllRows((from, to) =>
            admin
              .from("referral_earnings")
              .select("id, referrer_id, referred_user_id, subscription_request_id, amount_etb, created_at")
              .order("created_at", { ascending: false })
              .range(from, to),
          ).catch(() => [])
        : Promise.resolve([]),
      includeProgress
        ? fetchAllRows((from, to) =>
            admin
              .from("withdrawal_requests")
              .select("id, user_id, wallet, amount_etb, payout_method, account_details, status, admin_note, reviewed_by, reviewed_at, created_at")
              .order("created_at", { ascending: false })
              .range(from, to),
          ).catch(() => [])
        : Promise.resolve([]),
    ]);

  const studentReports = includeProgress
    ? buildStudentProgressSummary(users, subscriptions, attempts, referrals)
    : undefined;

  const counts = {
    subjects: subjects.length,
    topics: topics.length,
    exams: exams.length,
    questions: questions.length,
    users: users.length,
    subscriptions: subscriptions.length,
    examAttempts: attempts.length,
    attemptAnswers: answers.length,
    referralEarnings: referrals.length,
    withdrawalRequests: withdrawals.length,
  };

  return {
    filename: `euee-exam-backup-${scope}-${exportedAt.slice(0, 10)}.json`,
    counts,
    payload: {
      meta: {
        app: "EUEE Exam",
        version: 1,
        scope,
        exportedAt,
        counts,
      },
      ...(includeCourses ? { subjects, topics, subscriptionPlans: plans } : {}),
      ...(includeExams ? { exams, questions, ...(includeCourses ? {} : { subjects }) } : {}),
      ...(includeProgress
        ? {
            studentProgressReports: studentReports,
            users,
            subscriptionRequests: subscriptions,
            examAttempts: attempts,
            attemptAnswers: answers,
            referralEarnings: referrals,
            withdrawalRequests: withdrawals,
          }
        : {}),
    },
  };
}

function buildStudentProgressSummary(
  users: { id: string; telegram_id: string; display_name: string | null; username: string | null; is_suspended: boolean; referred_by?: string | null; created_at: string }[],
  subscriptions: { user_id: string; status: string; stream: string; plan_name: string; amount_etb: number; expires_at: string | null }[],
  attempts: { user_id: string; status: string; total_questions: number; score: number | null }[],
  referrals: { referrer_id: string; amount_etb: number }[],
) {
  const nowMs = Date.now();
  const attemptsByUser = new Map<string, { total: number; completed: number; answeredTotal: number; scoreSum: number; scoreCount: number }>();
  for (const a of attempts) {
    const curr = attemptsByUser.get(a.user_id) ?? { total: 0, completed: 0, answeredTotal: 0, scoreSum: 0, scoreCount: 0 };
    curr.total += 1;
    if (a.status === "completed") curr.completed += 1;
    curr.answeredTotal += a.total_questions || 0;
    if (typeof a.score === "number") {
      curr.scoreSum += a.score;
      curr.scoreCount += 1;
    }
    attemptsByUser.set(a.user_id, curr);
  }

  const paidByUser = new Map<string, { totalPaidEtb: number; activePlan: string | null; activeStream: string | null; expiresAt: string | null }>();
  for (const s of subscriptions) {
    if (s.status !== "approved") continue;
    const curr = paidByUser.get(s.user_id) ?? { totalPaidEtb: 0, activePlan: null, activeStream: null, expiresAt: null };
    curr.totalPaidEtb += Number(s.amount_etb) || 0;
    if (s.expires_at && Date.parse(s.expires_at) > nowMs) {
      if (!curr.expiresAt || Date.parse(s.expires_at) > Date.parse(curr.expiresAt)) {
        curr.activePlan = s.plan_name;
        curr.activeStream = s.stream;
        curr.expiresAt = s.expires_at;
      }
    }
    paidByUser.set(s.user_id, curr);
  }

  const referralByUser = new Map<string, number>();
  for (const r of referrals) {
    referralByUser.set(r.referrer_id, (referralByUser.get(r.referrer_id) ?? 0) + (Number(r.amount_etb) || 0));
  }

  return users.map((u) => {
    const att = attemptsByUser.get(u.id);
    const pay = paidByUser.get(u.id);
    return {
      userId: u.id,
      telegramId: u.telegram_id,
      displayName: u.display_name,
      username: u.username,
      isSuspended: u.is_suspended,
      joinedAt: u.created_at,
      activePlan: pay?.activePlan ?? null,
      activeStream: pay?.activeStream ?? null,
      accessExpiresAt: pay?.expiresAt ?? null,
      totalPaidEtb: pay?.totalPaidEtb ?? 0,
      attemptsCount: att?.total ?? 0,
      completedAttempts: att?.completed ?? 0,
      averageScorePct: att && att.scoreCount > 0 ? Math.round((att.scoreSum / att.scoreCount) * 10) / 10 : null,
      referralEarnedEtb: referralByUser.get(u.id) ?? 0,
    };
  });
}

export async function sendBackupToTelegramChat(
  botToken: string,
  chatId: string,
  filename: string,
  jsonString: string,
  caption: string,
) {
  const fd = new FormData();
  fd.append("chat_id", chatId);
  fd.append("document", new Blob([jsonString], { type: "application/json" }), filename);
  fd.append("caption", caption.slice(0, 1000));

  const res = await fetch(`https://api.telegram.org/bot${botToken}/sendDocument`, {
    method: "POST",
    body: fd,
    cache: "no-store",
  });

  if (!res.ok) {
    const errJson = (await res.json().catch(() => null)) as { description?: string } | null;
    throw new Error(errJson?.description ?? `Telegram returned HTTP ${res.status}`);
  }
}
