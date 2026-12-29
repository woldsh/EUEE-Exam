import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import {
  getPlanById,
  isMissingSubscriptionsTableError,
  isPaymentMethod,
  isPlanId,
} from "@/lib/subscriptions";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(request: Request) {
  const check = await requireUser();
  if (!check.ok) return check.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (!isRecord(body)) {
    return NextResponse.json({ error: "Invalid payment submission." }, { status: 400 });
  }

  if (!isPlanId(body.planId)) {
    return NextResponse.json({ error: "Choose Monthly, Quarterly, or Yearly plan." }, { status: 400 });
  }
  const plan = getPlanById(body.planId)!;

  if (!isPaymentMethod(body.paymentMethod)) {
    return NextResponse.json({ error: "Choose Telebirr or CBE." }, { status: 400 });
  }

  const txRef = typeof body.transactionReference === "string" ? body.transactionReference.trim() : "";
  if (txRef.length < 4 || txRef.length > 100) {
    return NextResponse.json(
      { error: "Enter a valid transaction reference from your receipt (4–100 characters)." },
      { status: 400 },
    );
  }

  const subjectSlug =
    typeof body.subjectSlug === "string" && body.subjectSlug.trim()
      ? body.subjectSlug.trim().toLowerCase()
      : null;

  const { admin, userId } = check.context;

  let subjectId: string | null = null;
  if (subjectSlug) {
    const { data: subject } = await admin
      .from("subjects")
      .select("id")
      .eq("slug", subjectSlug)
      .maybeSingle();
    subjectId = subject?.id ?? null;
  }

  const { data: inserted, error } = await admin
    .from("subscriptions")
    .insert({
      user_id: userId,
      subject_id: subjectId,
      plan_id: plan.id,
      amount_etb: plan.priceEtb,
      duration_days: plan.durationDays,
      payment_method: body.paymentMethod,
      transaction_reference: txRef,
      status: "pending",
    })
    .select("id, plan_id, amount_etb, duration_days, payment_method, transaction_reference, status, created_at")
    .single();

  if (error) {
    if (isMissingSubscriptionsTableError(error)) {
      return NextResponse.json(
        { error: "Payment verification is not initialized yet. Ask admin to run the subscription migration." },
        { status: 503 },
      );
    }
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "This transaction reference has already been submitted. Keep checking your status or use a different reference." },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: "Could not submit your payment request." }, { status: 503 });
  }

  return NextResponse.json(
    { subscription: inserted },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
