import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { AcademicStream } from "@/lib/supabase/database.types";
import { isAcademicStream, type StreamSlug } from "@/lib/streams";
import { isMissingSubscriptionTableError, type PlanCode } from "@/lib/subscriptions";
import { isTelegramAdmin } from "@/lib/auth/require-admin";

export type ActivePlanSummary = {
  id: string;
  planCode: PlanCode;
  planName: string;
  stream: AcademicStream;
  expiresAt: string;
};

export type UserAccessStatus = {
  hasFullAccess: boolean;
  unlockedStreams: StreamSlug[];
  isAdmin: boolean;
  tableReady: boolean;
  activePlan: ActivePlanSummary | null;
  activePlans: ActivePlanSummary[];
  pendingRequest: {
    id: string;
    planCode: PlanCode;
    planName: string;
    stream: AcademicStream;
    amountEtb: number;
    paymentMethod: "telebirr" | "cbe";
    transactionReference: string;
    createdAt: string;
  } | null;
};

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

export async function getUserAccessStatus(admin: AdminClient, userId: string): Promise<UserAccessStatus> {
  let isAdmin = false;
  try {
    const profileRes = await admin.from("users").select("telegram_id").eq("id", userId).maybeSingle();
    if (!profileRes.error && profileRes.data) {
      isAdmin = isTelegramAdmin(profileRes.data.telegram_id);
    }
  } catch {
    isAdmin = false;
  }

  const nowIso = new Date().toISOString();
  const [activeRes, pendingRes] = await Promise.all([
    admin
      .from("subscription_requests")
      .select("id, plan_code, plan_name, stream, expires_at")
      .eq("user_id", userId)
      .eq("status", "approved")
      .gt("expires_at", nowIso)
      .order("expires_at", { ascending: false }),
    admin
      .from("subscription_requests")
      .select("id, plan_code, plan_name, stream, amount_etb, payment_method, transaction_reference, created_at")
      .eq("user_id", userId)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  if (isMissingSubscriptionTableError(activeRes.error) || isMissingSubscriptionTableError(pendingRes.error)) {
    return {
      hasFullAccess: isAdmin,
      unlockedStreams: isAdmin ? ["natural-science", "social-science"] : [],
      isAdmin,
      tableReady: false,
      activePlan: null,
      activePlans: [],
      pendingRequest: null,
    };
  }

  const activeRows = (activeRes.data ?? []).filter((r) => Boolean(r.expires_at));
  const activePlans: ActivePlanSummary[] = activeRows.map((row) => ({
    id: row.id,
    planCode: row.plan_code,
    planName: row.plan_name,
    stream: isAcademicStream(row.stream) ? row.stream : "both",
    expiresAt: row.expires_at!,
  }));

  const unlockedSet = new Set<StreamSlug>();
  if (isAdmin) {
    unlockedSet.add("natural-science");
    unlockedSet.add("social-science");
  } else {
    for (const p of activePlans) {
      if (p.stream === "both") {
        unlockedSet.add("natural-science");
        unlockedSet.add("social-science");
      } else {
        unlockedSet.add(p.stream);
      }
    }
  }

  const unlockedStreams = [...unlockedSet];
  const pendingRow = pendingRes.data;

  return {
    hasFullAccess:
      isAdmin ||
      (unlockedSet.has("natural-science") && unlockedSet.has("social-science")),
    unlockedStreams,
    isAdmin,
    tableReady: true,
    activePlan: activePlans[0] ?? null,
    activePlans,
    pendingRequest: pendingRow
      ? {
          id: pendingRow.id,
          planCode: pendingRow.plan_code,
          planName: pendingRow.plan_name,
          stream: isAcademicStream(pendingRow.stream) ? pendingRow.stream : "both",
          amountEtb: pendingRow.amount_etb,
          paymentMethod: pendingRow.payment_method,
          transactionReference: pendingRow.transaction_reference,
          createdAt: pendingRow.created_at,
        }
      : null,
  };
}
