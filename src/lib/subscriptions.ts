export const FREE_QUESTION_LIMIT = 35;

export type PlanCode = "monthly" | "quarterly" | "yearly";
export type PaymentMethod = "telebirr" | "cbe";

export type SubscriptionPlan = {
  code: PlanCode;
  name: string;
  durationLabel: string;
  durationDays: number;
  amountEtb: number;
  billingLabel: string;
  badge?: string;
};

export const SUBSCRIPTION_PLANS: readonly SubscriptionPlan[] = [
  {
    code: "monthly",
    name: "Monthly",
    durationLabel: "1 month access",
    durationDays: 30,
    amountEtb: 100,
    billingLabel: "one-time payment",
  },
  {
    code: "quarterly",
    name: "Quarterly",
    durationLabel: "3 months access",
    durationDays: 90,
    amountEtb: 250,
    billingLabel: "one-time payment",
    badge: "Popular",
  },
  {
    code: "yearly",
    name: "Yearly",
    durationLabel: "365 days access",
    durationDays: 365,
    amountEtb: 450,
    billingLabel: "one-time payment",
    badge: "Best Value",
  },
] as const;

export const PAYMENT_METHODS: Record<
  PaymentMethod,
  {
    id: PaymentMethod;
    label: string;
    subtitle: string;
    numberLabel: string;
    accountNumber: string;
    copyValue: string;
    accountName: string;
  }
> = {
  telebirr: {
    id: "telebirr",
    label: "Telebirr",
    subtitle: "Fast mobile money transfer",
    numberLabel: "Telebirr number",
    accountNumber: "251 921843172",
    copyValue: "251921843172",
    accountName: "esayas",
  },
  cbe: {
    id: "cbe",
    label: "CBE",
    subtitle: "Commercial Bank of Ethiopia",
    numberLabel: "CBE account number",
    accountNumber: "1000279474493",
    copyValue: "1000279474493",
    accountName: "esayas",
  },
};

export function getPlanByCode(code: unknown): SubscriptionPlan | null {
  if (typeof code !== "string") return null;
  return SUBSCRIPTION_PLANS.find((plan) => plan.code === code) ?? null;
}

export function isPaymentMethod(value: unknown): value is PaymentMethod {
  return value === "telebirr" || value === "cbe";
}

export function isMissingSubscriptionTableError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    Boolean(error.message?.includes("subscription_requests"))
  );
}

export function hasStreamAccess(
  access: { isAdmin?: boolean; hasFullAccess?: boolean; unlockedStreams?: ("natural-science" | "social-science")[] } | null | undefined,
  courseStream: "natural-science" | "social-science" | "both",
): boolean {
  if (!access) return false;
  if (access.isAdmin) return true;
  const unlocked = access.unlockedStreams ?? [];
  if (courseStream === "both") {
    return unlocked.length > 0 || Boolean(access.hasFullAccess);
  }
  return unlocked.includes(courseStream);
}
