import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";
import { isAcademicStream } from "@/lib/streams";
import { FREE_QUESTION_LIMIT } from "@/lib/subscriptions";

type UserRow = {
  id: string;
  telegram_id: string;
  display_name: string | null;
  username: string | null;
  is_suspended: boolean;
  referred_by?: string | null;
  created_at: string;
};

type SubRow = {
  id: string;
  user_id: string;
  stream: string | null;
  plan_code: string;
  plan_name: string;
  amount_etb: number;
  payment_method: string;
  status: string;
  reviewed_at: string | null;
  expires_at: string | null;
  created_at: string;
};

type RefRow = {
  id: string;
  referrer_id: string;
  referred_user_id: string;
  amount_etb: number;
  created_at: string;
};

type WithdrawRow = {
  amount_etb: number;
  status: string;
};

type AttemptRow = {
  user_id: string;
  total_questions: number;
  status: string;
};

type AnswerRow = {
  user_id: string;
  question_order: number | null;
};

async function fetchAll<T>(
  query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  pageSize = 1000,
  maxRows = 25000,
): Promise<T[]> {
  const out: T[] = [];
  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const { data, error } = await query(offset, offset + pageSize - 1);
    if (error) break;
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < pageSize) break;
  }
  return out;
}

function dayKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function monthKey(date: Date) {
  return date.toISOString().slice(0, 7);
}

export async function GET() {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  const { admin } = check.context;
  const now = new Date();
  const nowMs = now.getTime();
  const sevenDaysMs = nowMs + 7 * 24 * 60 * 60 * 1000;
  const thirtyDaysAgoMs = nowMs - 30 * 24 * 60 * 60 * 1000;
  const currentMonth = monthKey(now);

  const [users, subs, referrals, withdrawals, attempts, answers] = await Promise.all([
    fetchAll<UserRow>((from, to) =>
      admin
        .from("users")
        .select("id, telegram_id, display_name, username, is_suspended, referred_by, created_at")
        .order("created_at", { ascending: false })
        .range(from, to),
    ),
    fetchAll<SubRow>((from, to) =>
      admin
        .from("subscription_requests")
        .select("id, user_id, stream, plan_code, plan_name, amount_etb, payment_method, status, reviewed_at, expires_at, created_at")
        .order("created_at", { ascending: false })
        .range(from, to),
    ),
    fetchAll<RefRow>((from, to) =>
      admin
        .from("referral_earnings")
        .select("id, referrer_id, referred_user_id, amount_etb, created_at")
        .order("created_at", { ascending: false })
        .range(from, to),
    ),
    fetchAll<WithdrawRow>((from, to) =>
      admin.from("withdrawal_requests").select("amount_etb, status").range(from, to),
    ),
    fetchAll<AttemptRow>((from, to) =>
      admin.from("exam_attempts").select("user_id, total_questions, status").range(from, to),
    ),
    fetchAll<AnswerRow>((from, to) =>
      admin.from("attempt_answers").select("user_id, question_order").range(from, to),
    ),
  ]);

  const usersById = new Map<string, UserRow>();
  for (const u of users) usersById.set(u.id, u);

  // Build daily (last 14 days) and monthly (last 6 months) buckets
  const dailyBuckets = new Map<string, { date: string; label: string; revenueEtb: number; count: number }>();
  const dayFmt = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
  for (let i = 13; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
    const key = dayKey(d);
    dailyBuckets.set(key, { date: key, label: dayFmt.format(d), revenueEtb: 0, count: 0 });
  }

  const monthlyBuckets = new Map<string, { monthKey: string; label: string; revenueEtb: number; count: number }>();
  const monthFmt = new Intl.DateTimeFormat("en", { month: "short", year: "2-digit", timeZone: "UTC" });
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = monthKey(d);
    monthlyBuckets.set(key, { monthKey: key, label: monthFmt.format(d), revenueEtb: 0, count: 0 });
  }

  let totalRevenueEtb = 0;
  let monthRevenueEtb = 0;
  let last30DaysRevenueEtb = 0;
  let totalApprovedPayments = 0;
  let pendingPayments = 0;
  let rejectedPayments = 0;
  let pendingEtb = 0;

  const streamStats = {
    "natural-science": { users: new Set<string>(), revenueEtb: 0, payments: 0 },
    "social-science": { users: new Set<string>(), revenueEtb: 0, payments: 0 },
    both: { users: new Set<string>(), revenueEtb: 0, payments: 0 },
  };
  const methodStats = {
    telebirr: { count: 0, revenueEtb: 0 },
    cbe: { count: 0, revenueEtb: 0 },
  };
  const planStats = new Map<string, { planCode: string; label: string; count: number; revenueEtb: number }>();

  const paidEverUserIds = new Set<string>();
  const requestedPaymentUserIds = new Set<string>();
  const activeSubByUser = new Map<string, SubRow>();

  for (const s of subs) {
    requestedPaymentUserIds.add(s.user_id);
    const amount = Number(s.amount_etb) || 0;

    if (s.status === "pending") {
      pendingPayments += 1;
      pendingEtb += amount;
      continue;
    }
    if (s.status === "rejected") {
      rejectedPayments += 1;
      continue;
    }
    if (s.status !== "approved") continue;

    // Approved payment
    totalApprovedPayments += 1;
    totalRevenueEtb += amount;
    paidEverUserIds.add(s.user_id);

    const ts = Date.parse(s.reviewed_at ?? s.created_at);
    if (!Number.isNaN(ts)) {
      const d = new Date(ts);
      const dk = dayKey(d);
      const mk = monthKey(d);
      if (mk === currentMonth) monthRevenueEtb += amount;
      if (ts >= thirtyDaysAgoMs) last30DaysRevenueEtb += amount;

      const db = dailyBuckets.get(dk);
      if (db) {
        db.revenueEtb += amount;
        db.count += 1;
      }
      const mb = monthlyBuckets.get(mk);
      if (mb) {
        mb.revenueEtb += amount;
        mb.count += 1;
      }
    }

    const streamKey = isAcademicStream(s.stream) ? s.stream : "both";
    streamStats[streamKey].users.add(s.user_id);
    streamStats[streamKey].revenueEtb += amount;
    streamStats[streamKey].payments += 1;

    if (s.payment_method === "cbe") {
      methodStats.cbe.count += 1;
      methodStats.cbe.revenueEtb += amount;
    } else {
      methodStats.telebirr.count += 1;
      methodStats.telebirr.revenueEtb += amount;
    }

    const currPlan = planStats.get(s.plan_code) ?? {
      planCode: s.plan_code,
      label: s.plan_name || s.plan_code,
      count: 0,
      revenueEtb: 0,
    };
    currPlan.count += 1;
    currPlan.revenueEtb += amount;
    planStats.set(s.plan_code, currPlan);

    if (s.expires_at && Date.parse(s.expires_at) > nowMs) {
      const existing = activeSubByUser.get(s.user_id);
      if (!existing || Date.parse(s.expires_at) > Date.parse(existing.expires_at ?? "")) {
        activeSubByUser.set(s.user_id, s);
      }
    }
  }

  // Active vs expiring vs expired users
  const expiringSoon: {
    userId: string;
    displayName: string;
    username: string | null;
    telegramId: string;
    planName: string;
    stream: string;
    expiresAt: string;
    daysLeft: number;
  }[] = [];

  for (const [userId, sub] of activeSubByUser.entries()) {
    if (!sub.expires_at) continue;
    const expMs = Date.parse(sub.expires_at);
    if (expMs <= sevenDaysMs) {
      const u = usersById.get(userId);
      expiringSoon.push({
        userId,
        displayName: u?.display_name || "Student",
        username: u?.username ?? null,
        telegramId: u?.telegram_id ?? "—",
        planName: sub.plan_name,
        stream: isAcademicStream(sub.stream) ? sub.stream : "both",
        expiresAt: sub.expires_at,
        daysLeft: Math.max(1, Math.ceil((expMs - nowMs) / (24 * 60 * 60 * 1000))),
      });
    }
  }
  expiringSoon.sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt));

  const paidActiveUsers = activeSubByUser.size;
  const expiredPaidUsers = [...paidEverUserIds].filter((id) => !activeSubByUser.has(id)).length;
  const totalUsers = users.length;
  const freeUsers = Math.max(0, totalUsers - paidActiveUsers);

  // Study funnel & free-limit (question 35) tracking
  const activeLearnerIds = new Set<string>();
  const answeredCountByUser = new Map<string, number>();
  const hitFreeLimitUserIds = new Set<string>();

  for (const a of attempts) {
    activeLearnerIds.add(a.user_id);
    if (a.total_questions >= FREE_QUESTION_LIMIT) {
      hitFreeLimitUserIds.add(a.user_id);
    }
  }
  for (const ans of answers) {
    activeLearnerIds.add(ans.user_id);
    const nextCount = (answeredCountByUser.get(ans.user_id) ?? 0) + 1;
    answeredCountByUser.set(ans.user_id, nextCount);
    if (nextCount >= FREE_QUESTION_LIMIT || (ans.question_order ?? 0) >= FREE_QUESTION_LIMIT) {
      hitFreeLimitUserIds.add(ans.user_id);
    }
  }
  // Anyone who submitted a payment request also hit/chose to upgrade past the free tier
  for (const uid of requestedPaymentUserIds) {
    activeLearnerIds.add(uid);
    hitFreeLimitUserIds.add(uid);
  }
  const stoppedAtFreeLimitUsers = [...hitFreeLimitUserIds].filter((id) => !paidEverUserIds.has(id)).length;

  // Referrals leaderboard
  const invitedCountByUser = new Map<string, number>();
  for (const u of users) {
    if (u.referred_by) {
      invitedCountByUser.set(u.referred_by, (invitedCountByUser.get(u.referred_by) ?? 0) + 1);
    }
  }

  let totalReferralEarningsEtb = 0;
  const earnedByReferrer = new Map<string, { earnedEtb: number; paidReferredIds: Set<string> }>();
  for (const r of referrals) {
    const amt = Number(r.amount_etb) || 0;
    totalReferralEarningsEtb += amt;
    const curr = earnedByReferrer.get(r.referrer_id) ?? { earnedEtb: 0, paidReferredIds: new Set<string>() };
    curr.earnedEtb += amt;
    curr.paidReferredIds.add(r.referred_user_id);
    earnedByReferrer.set(r.referrer_id, curr);
  }

  const referrerIds = new Set([...invitedCountByUser.keys(), ...earnedByReferrer.keys()]);
  const topReferrers = [...referrerIds]
    .map((referrerId) => {
      const u = usersById.get(referrerId);
      const earn = earnedByReferrer.get(referrerId);
      return {
        userId: referrerId,
        displayName: u?.display_name || "Student",
        username: u?.username ?? null,
        telegramId: u?.telegram_id ?? "—",
        invitedCount: invitedCountByUser.get(referrerId) ?? 0,
        paidReferralsCount: earn?.paidReferredIds.size ?? 0,
        totalEarnedEtb: earn?.earnedEtb ?? 0,
      };
    })
    .sort((a, b) => b.totalEarnedEtb - a.totalEarnedEtb || b.invitedCount - a.invitedCount)
    .slice(0, 10);

  let pendingWithdrawalsEtb = 0;
  let paidWithdrawalsEtb = 0;
  for (const w of withdrawals) {
    const amt = Number(w.amount_etb) || 0;
    if (w.status === "pending") pendingWithdrawalsEtb += amt;
    if (w.status === "paid") paidWithdrawalsEtb += amt;
  }

  const conversionRatePct =
    totalUsers > 0 ? Math.round((paidEverUserIds.size / totalUsers) * 1000) / 10 : 0;
  const freeLimitConversionPct =
    hitFreeLimitUserIds.size > 0
      ? Math.round((paidEverUserIds.size / hitFreeLimitUserIds.size) * 1000) / 10
      : 0;
  const safeStreamDenom = totalRevenueEtb > 0 ? totalRevenueEtb : 1;

  return NextResponse.json(
    {
      generatedAt: now.toISOString(),
      freeQuestionLimit: FREE_QUESTION_LIMIT,
      summary: {
        totalRevenueEtb,
        monthRevenueEtb,
        last30DaysRevenueEtb,
        totalApprovedPayments,
        pendingPayments,
        rejectedPayments,
        pendingEtb,
        avgOrderEtb: totalApprovedPayments > 0 ? Math.round(totalRevenueEtb / totalApprovedPayments) : 0,
        totalUsers,
        paidActiveUsers,
        paidEverUsers: paidEverUserIds.size,
        expiringIn7DaysUsers: expiringSoon.length,
        expiredPaidUsers,
        freeUsers,
        stoppedAtFreeLimitUsers,
        conversionRatePct,
        freeLimitConversionPct,
        totalReferralEarningsEtb,
        pendingWithdrawalsEtb,
        paidWithdrawalsEtb,
      },
      dailyRevenue: [...dailyBuckets.values()],
      monthlyRevenue: [...monthlyBuckets.values()],
      streamSplit: {
        naturalScience: {
          users: streamStats["natural-science"].users.size,
          payments: streamStats["natural-science"].payments,
          revenueEtb: streamStats["natural-science"].revenueEtb,
          pct: Math.round((streamStats["natural-science"].revenueEtb / safeStreamDenom) * 100),
        },
        socialScience: {
          users: streamStats["social-science"].users.size,
          payments: streamStats["social-science"].payments,
          revenueEtb: streamStats["social-science"].revenueEtb,
          pct: Math.round((streamStats["social-science"].revenueEtb / safeStreamDenom) * 100),
        },
        both: {
          users: streamStats.both.users.size,
          payments: streamStats.both.payments,
          revenueEtb: streamStats.both.revenueEtb,
          pct: Math.round((streamStats.both.revenueEtb / safeStreamDenom) * 100),
        },
      },
      paymentMethodSplit: methodStats,
      planSplit: [...planStats.values()].sort((a, b) => b.revenueEtb - a.revenueEtb),
      funnel: {
        totalUsers,
        activeLearners: activeLearnerIds.size,
        hitFreeLimit: hitFreeLimitUserIds.size,
        requestedPayment: requestedPaymentUserIds.size,
        paidUsers: paidEverUserIds.size,
      },
      expiringSoon: expiringSoon.slice(0, 20),
      topReferrers,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
