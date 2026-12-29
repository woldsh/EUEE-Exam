import { isTelegramAdmin } from "@/lib/auth/require-admin";
import { isMissingSubscriptionsTableError } from "@/lib/subscriptions";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

export type ActiveAccessInfo = {
  hasFullAccess: boolean;
  isAdmin: boolean;
  planId: string | null;
  expiresAt: string | null;
  pendingCount: number;
};

/**
 * Checks whether a user currently has full unlocked access (either via
 * TELEGRAM_ADMIN_IDS allowlist or an approved non-expired subscription).
 */
export async function getUserAccessStatus(
  userId: string | null | undefined,
  admin?: AdminClient,
): Promise<ActiveAccessInfo> {
  if (!userId) {
    return { hasFullAccess: false, isAdmin: false, planId: null, expiresAt: null, pendingCount: 0 };
  }

  const client = admin ?? createSupabaseAdminClient();

  const { data: profile } = await client
    .from("users")
    .select("telegram_id")
    .eq("id", userId)
    .maybeSingle();

  if (profile && isTelegramAdmin(profile.telegram_id)) {
    return { hasFullAccess: true, isAdmin: true, planId: "admin", expiresAt: null, pendingCount: 0 };
  }

  const nowIso = new Date().toISOString();
  const { data: subs, error } = await client
    .from("subscriptions")
    .select("plan_id, status, expires_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    if (isMissingSubscriptionsTableError(error)) {
      return { hasFullAccess: false, isAdmin: false, planId: null, expiresAt: null, pendingCount: 0 };
    }
    return { hasFullAccess: false, isAdmin: false, planId: null, expiresAt: null, pendingCount: 0 };
  }

  const rows = subs ?? [];
  const active = rows.find(
    (row) => row.status === "approved" && row.expires_at && row.expires_at > nowIso,
  );
  const pendingCount = rows.filter((row) => row.status === "pending").length;

  return {
    hasFullAccess: Boolean(active),
    isAdmin: false,
    planId: active?.plan_id ?? null,
    expiresAt: active?.expires_at ?? null,
    pendingCount,
  };
}

/**
 * Determines the first (free preview) exam paper key for a course so only
 * the first 35 questions of that paper are unlocked for non-subscribers.
 */
export async function getFreePaperKeyForCourse(
  courseId: string,
  admin: AdminClient,
): Promise<{ type: "exam_id" | "source"; value: string } | null> {
  const { data: rows } = await admin
    .from("questions")
    .select("exam_id, source")
    .eq("subject_id", courseId)
    .order("id")
    .limit(1000);

  const list = rows ?? [];
  if (!list.length) return null;

  const examIds = [...new Set(list.flatMap((r) => (r.exam_id ? [r.exam_id] : [])))];
  if (examIds.length > 0) {
    const { data: exams } = await admin
      .from("exams")
      .select("id, year, month, name")
      .in("id", examIds)
      .order("year", { ascending: false })
      .order("month", { ascending: false, nullsFirst: false })
      .order("name", { ascending: true })
      .limit(1);
    if (exams?.[0]) {
      return { type: "exam_id", value: exams[0].id };
    }
  }

  const firstSource = list.find((r) => r.source && r.source.trim())?.source?.trim();
  if (firstSource) return { type: "source", value: firstSource };

  return null;
}

export type SubscriptionRow = Database["public"]["Tables"]["subscriptions"]["Row"];
