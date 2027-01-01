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

export type PaymentReceiptSummary = {
  id: string;
  receiptNumber: string;
  planName: string;
  stream: AcademicStream;
  amountEtb: number;
  paymentMethod: "telebirr" | "cbe";
  transactionReference: string;
  issuedAt: string;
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
  rejectedRequest: {
    id: string;
    planCode: PlanCode;
    planName: string;
    stream: AcademicStream;
    amountEtb: number;
    paymentMethod: "telebirr" | "cbe";
    transactionReference: string;
    adminNote: string | null;
  } | null;
  receipts: PaymentReceiptSummary[];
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
  const [activeRes, pendingRes, rejectedRes] = await Promise.all([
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
    admin
      .from("subscription_requests")
      .select("id, plan_code, plan_name, stream, amount_etb, payment_method, transaction_reference, admin_note")
      .eq("user_id", userId)
      .eq("status", "rejected")
      .order("reviewed_at", { ascending: false })
      .limit(50),
  ]);

  if (
    isMissingSubscriptionTableError(activeRes.error) ||
    isMissingSubscriptionTableError(pendingRes.error) ||
    isMissingSubscriptionTableError(rejectedRes.error)
  ) {
    return {
      hasFullAccess: isAdmin,
      unlockedStreams: isAdmin ? ["natural-science", "social-science"] : [],
      isAdmin,
      tableReady: false,
      activePlan: null,
      activePlans: [],
      pendingRequest: null,
      rejectedRequest: null,
      receipts: [],
    };
  }

  const [receiptsRes, resubmissionsRes] = await Promise.all([
    admin
      .from("payment_receipts")
      .select("id, receipt_number, plan_name, stream, amount_etb, payment_method, transaction_reference, issued_at, expires_at")
      .eq("user_id", userId)
      .order("issued_at", { ascending: false })
      .limit(20),
    admin
      .from("subscription_requests")
      .select("resubmission_of")
      .eq("user_id", userId)
      .in("status", ["pending", "approved"])
      .not("resubmission_of", "is", null),
  ]);
  if (receiptsRes.error && !isMissingSubscriptionTableError(receiptsRes.error)) {
    console.error("Could not load payment receipt history:", receiptsRes.error.message);
  }
  if (resubmissionsRes.error && !isMissingSubscriptionTableError(resubmissionsRes.error)) {
    console.error("Could not check rejected payment resubmissions:", resubmissionsRes.error.message);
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
  const resubmittedIds = new Set((resubmissionsRes.data ?? []).map((row) => row.resubmission_of));
  const rejectedRow = (rejectedRes.data ?? []).find((row) => !resubmittedIds.has(row.id)) ?? null;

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
    rejectedRequest: rejectedRow
        ? {
            id: rejectedRow.id,
            planCode: rejectedRow.plan_code,
            planName: rejectedRow.plan_name,
            stream: isAcademicStream(rejectedRow.stream) ? rejectedRow.stream : "both",
            amountEtb: rejectedRow.amount_etb,
            paymentMethod: rejectedRow.payment_method,
            transactionReference: rejectedRow.transaction_reference,
            adminNote: rejectedRow.admin_note,
          }
        : null,
    receipts: (receiptsRes.data ?? []).map((receipt) => ({
        id: receipt.id,
        receiptNumber: receipt.receipt_number,
        planName: receipt.plan_name,
        stream: isAcademicStream(receipt.stream) ? receipt.stream : "both",
        amountEtb: receipt.amount_etb,
        paymentMethod: receipt.payment_method,
        transactionReference: receipt.transaction_reference,
        issuedAt: receipt.issued_at,
        expiresAt: receipt.expires_at,
    })),
  };
}
