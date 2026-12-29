import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isMissingSubscriptionTableError, type PlanCode } from "@/lib/subscriptions";
import { isTelegramAdmin } from "@/lib/auth/require-admin";

export type UserAccessStatus = {
  hasFullAccess: boolean;
  isAdmin: boolean;
  tableReady: boolean;
  activePlan: {
    id: string;
    planCode: PlanCode;
    planName: string;
    expiresAt: string;
  } | null;
  pendingRequest: {
    id: string;
    planCode: PlanCode;
    planName: string;
    amountEtb: number;
    paymentMethod: "telebirr" | "cbe";
    transactionReference: string;
    createdAt: string;
  } | null;
};

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

export async function getUserAccessStatus(admin: AdminClient, userId: string): Promise<UserAccessStatus> {
  // Check if user is an admin (admins always have full access).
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
      .select("id, plan_code, plan_name, expires_at")
      .eq("user_id", userId)
      .eq("status", "approved")
      .gt("expires_at", nowIso)
      .order("expires_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin
      .from("subscription_requests")
      .select("id, plan_code, plan_name, amount_etb, payment_method, transaction_reference, created_at")
      .eq("user_id", userId)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  if (isMissingSubscriptionTableError(activeRes.error) || isMissingSubscriptionTableError(pendingRes.error)) {
    return {
      hasFullAccess: isAdmin,
      isAdmin,
      tableReady: false,
      activePlan: null,
      pendingRequest: null,
    };
  }

  const activeRow = activeRes.data;
  const pendingRow = pendingRes.data;

  return {
    hasFullAccess: isAdmin || Boolean(activeRow),
    isAdmin,
    tableReady: true,
    activePlan: activeRow && activeRow.expires_at
      ? {
          id: activeRow.id,
          planCode: activeRow.plan_code,
          planName: activeRow.plan_name,
          expiresAt: activeRow.expires_at,
        }
      : null,
    pendingRequest: pendingRow
      ? {
          id: pendingRow.id,
          planCode: pendingRow.plan_code,
          planName: pendingRow.plan_name,
          amountEtb: pendingRow.amount_etb,
          paymentMethod: pendingRow.payment_method,
          transactionReference: pendingRow.transaction_reference,
          createdAt: pendingRow.created_at,
        }
      : null,
  };
}
