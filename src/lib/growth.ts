export type PromoKind = "discount_percent" | "discount_fixed" | "free_trial";

export const GROUP_DISCOUNT_TIERS: Record<number, number> = {
  3: 15,
  4: 20,
  5: 25,
};

export function getGroupDiscountPercent(targetSize: number): number {
  return GROUP_DISCOUNT_TIERS[targetSize] ?? 15;
}

export function normalizePromoCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
}

export function computeDiscountedAmount(
  baseEtb: number,
  kind: PromoKind,
  discountValue: number,
): { finalEtb: number; discountEtb: number } {
  const safeBase = Math.max(1, Math.round(baseEtb));
  if (kind === "free_trial") {
    return { finalEtb: 0, discountEtb: safeBase };
  }
  if (kind === "discount_percent") {
    const pct = Math.min(99, Math.max(1, Math.round(discountValue)));
    const discountEtb = Math.min(safeBase - 1, Math.round((safeBase * pct) / 100));
    return { finalEtb: Math.max(1, safeBase - discountEtb), discountEtb };
  }
  const fixed = Math.max(0, Math.round(discountValue));
  const discountEtb = Math.min(safeBase - 1, fixed);
  return { finalEtb: Math.max(1, safeBase - discountEtb), discountEtb };
}

export function generateGroupCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 6; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `GRP-${suffix}`;
}

export function getMockEventStatus(startsAt: string, endsAt: string, nowMs = Date.now()) {
  const start = Date.parse(startsAt);
  const end = Date.parse(endsAt);
  if (nowMs < start) return "upcoming" as const;
  if (nowMs >= start && nowMs < end) return "live" as const;
  return "ended" as const;
}

export function calculatePercentile(rank: number, total: number): number {
  if (total <= 1) return 100;
  return Math.max(1, Math.round(((total - rank) / (total - 1)) * 100));
}
