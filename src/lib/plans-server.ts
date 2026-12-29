import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { SUBSCRIPTION_PLANS, type PlanCode, type SubscriptionPlan } from "@/lib/subscriptions";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

export async function loadLiveSubscriptionPlans(admin: AdminClient): Promise<SubscriptionPlan[]> {
  try {
    const { data, error } = await admin
      .from("subscription_plans")
      .select("code, name, duration_label, duration_days, amount_etb, billing_label, badge, sort_order")
      .order("sort_order", { ascending: true });

    if (error || !data || data.length === 0) {
      return [...SUBSCRIPTION_PLANS];
    }

    return data.map((row) => ({
      code: row.code,
      name: row.name,
      durationLabel: row.duration_label,
      durationDays: row.duration_days,
      amountEtb: row.amount_etb,
      billingLabel: row.billing_label,
      ...(row.badge ? { badge: row.badge } : {}),
    }));
  } catch {
    return [...SUBSCRIPTION_PLANS];
  }
}

export async function getLivePlanByCode(
  admin: AdminClient,
  code: unknown,
): Promise<SubscriptionPlan | null> {
  if (typeof code !== "string") return null;
  const plans = await loadLiveSubscriptionPlans(admin);
  return plans.find((plan) => plan.code === (code as PlanCode)) ?? null;
}
