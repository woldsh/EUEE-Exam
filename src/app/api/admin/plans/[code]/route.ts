import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";
import type { PlanCode } from "@/lib/subscriptions";

const VALID_CODES = new Set<PlanCode>(["monthly", "quarterly", "yearly"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function PATCH(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  const { code } = await params;
  if (!VALID_CODES.has(code as PlanCode)) {
    return NextResponse.json({ error: "Invalid plan code." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (!isRecord(body)) {
    return NextResponse.json({ error: "Invalid plan payload." }, { status: 400 });
  }

  const updates: {
    amount_etb?: number;
    duration_days?: number;
    duration_label?: string;
    name?: string;
  } = {};

  if (body.amountEtb !== undefined) {
    const amount = Number(body.amountEtb);
    if (!Number.isInteger(amount) || amount < 1 || amount > 100_000) {
      return NextResponse.json({ error: "Amount must be a whole number between 1 and 100,000 ETB." }, { status: 400 });
    }
    updates.amount_etb = amount;
  }
  if (body.durationDays !== undefined) {
    const days = Number(body.durationDays);
    if (!Number.isInteger(days) || days < 1 || days > 1_825) {
      return NextResponse.json({ error: "Duration days must be between 1 and 1825." }, { status: 400 });
    }
    updates.duration_days = days;
  }
  if (body.durationLabel !== undefined) {
    if (typeof body.durationLabel !== "string" || !body.durationLabel.trim() || body.durationLabel.trim().length > 60) {
      return NextResponse.json({ error: "Duration label must be 1 to 60 characters." }, { status: 400 });
    }
    updates.duration_label = body.durationLabel.trim();
  }
  if (body.name !== undefined) {
    if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 50) {
      return NextResponse.json({ error: "Plan name must be 1 to 50 characters." }, { status: 400 });
    }
    updates.name = body.name.trim();
  }

  if (!Object.keys(updates).length) {
    return NextResponse.json({ error: "No valid fields to update." }, { status: 400 });
  }

  const { data, error } = await check.context.admin
    .from("subscription_plans")
    .update(updates)
    .eq("code", code as PlanCode)
    .select("code, name, duration_label, duration_days, amount_etb, billing_label, badge")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: "Could not update plan price." }, { status: 503 });
  }
  if (!data) {
    return NextResponse.json({ error: "Plan not found." }, { status: 404 });
  }

  return NextResponse.json(
    {
      plan: {
        code: data.code,
        name: data.name,
        durationLabel: data.duration_label,
        durationDays: data.duration_days,
        amountEtb: data.amount_etb,
        billingLabel: data.billing_label,
        ...(data.badge ? { badge: data.badge } : {}),
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
