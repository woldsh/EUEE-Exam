export const FREE_QUESTION_LIMIT = 35;

export type SubscriptionPlanId = "monthly" | "quarterly" | "yearly";
export type PaymentMethod = "telebirr" | "cbe";
export type SubscriptionStatus = "pending" | "approved" | "rejected";

export type SubscriptionPlan = {
  id: SubscriptionPlanId;
  name: string;
  durationLabel: string;
  durationDays: number;
  priceEtb: number;
  badge?: string;
};

export const SUBSCRIPTION_PLANS: readonly SubscriptionPlan[] = [
  {
    id: "monthly",
    name: "Monthly",
    durationLabel: "1 month access",
    durationDays: 30,
    priceEtb: 100,
  },
  {
    id: "quarterly",
    name: "Quarterly",
    durationLabel: "3 months access",
    durationDays: 90,
    priceEtb: 250,
    badge: "Popular",
  },
  {
    id: "yearly",
    name: "Yearly",
    durationLabel: "365 days access",
    durationDays: 365,
    priceEtb: 450,
    badge: "Best Value",
  },
] as const;

export const PAYMENT_ACCOUNTS = {
  telebirr: {
    id: "telebirr" as const,
    label: "Telebirr",
    numberLabel: "Telebirr number",
    accountNumber: "251 921843172",
    copyValue: "0921843172",
    accountName: "esayas",
    subtitle: "Instant mobile money transfer",
  },
  cbe: {
    id: "cbe" as const,
    label: "CBE",
    numberLabel: "CBE account number",
    accountNumber: "1000279474493",
    copyValue: "1000279474493",
    accountName: "esayas",
    subtitle: "Commercial Bank of Ethiopia",
  },
} as const;

export function getPlanById(id: string | null | undefined): SubscriptionPlan | null {
  return SUBSCRIPTION_PLANS.find((plan) => plan.id === id) ?? null;
}

export function isPlanId(value: unknown): value is SubscriptionPlanId {
  return value === "monthly" || value === "quarterly" || value === "yearly";
}

export function isPaymentMethod(value: unknown): value is PaymentMethod {
  return value === "telebirr" || value === "cbe";
}

export function isMissingSubscriptionsTableError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    Boolean(error.message?.includes("subscriptions"))
  );
}
