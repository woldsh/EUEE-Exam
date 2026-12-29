import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { getPlanByCode, isMissingSubscriptionTableError, isPaymentMethod } from "@/lib/subscriptions";
import { getUserAccessStatus } from "@/lib/subscriptions-server";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function GET() {
  const check = await requireUser();
  if (!check.ok) return check.response;

  const access = await getUserAccessStatus(check.context.admin, check.context.userId);
  return NextResponse.json(access, { headers: { "Cache-Control": "no-store" } });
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
    return NextResponse.json({ error: "Invalid subscription request." }, { status: 400 });
  }

  const plan = getPlanByCode(body.planCode);
  if (!plan) {
    return NextResponse.json({ error: "Choose Monthly, Quarterly, or Yearly plan." }, { status: 400 });
  }

  if (!isPaymentMethod(body.paymentMethod)) {
    return NextResponse.json({ error: "Payment method must be Telebirr or CBE." }, { status: 400 });
  }

  const transactionReference =
    typeof body.transactionReference === "string" ? body.transactionReference.trim() : "";
  if (transactionReference.length < 3 || transactionReference.length > 100) {
    return NextResponse.json(
      { error: "Enter a valid transaction reference from your receipt (3 to 100 characters)." },
      { status: 400 },
    );
  }

  const { admin, userId } = check.context;
  let subjectId: string | null = null;
  if (typeof body.subjectSlug === "string" && body.subjectSlug.trim()) {
    const slug = body.subjectSlug.trim().toLowerCase();
    const { data: subject } = await admin.from("subjects").select("id").eq("slug", slug).maybeSingle();
    subjectId = subject?.id ?? null;
  } else if (typeof body.subjectId === "string" && UUID_PATTERN.test(body.subjectId.trim())) {
    subjectId = body.subjectId.trim();
  }

  const { data, error } = await admin
    .from("subscription_requests")
    .insert({
      user_id: userId,
      subject_id: subjectId,
      plan_code: plan.code,
      plan_name: plan.name,
      amount_etb: plan.amountEtb,
      duration_days: plan.durationDays,
      payment_method: body.paymentMethod,
      transaction_reference: transactionReference,
      status: "pending",
    })
    .select("id, plan_code, plan_name, amount_etb, duration_days, payment_method, transaction_reference, status, created_at")
    .single();

  if (error) {
    if (isMissingSubscriptionTableError(error)) {
      return NextResponse.json(
        { error: "Subscriptions are not enabled yet. Please ask admin to run the latest database migration." },
        { status: 503 },
      );
    }
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "This transaction reference has already been submitted. Keep your receipt and wait for admin verification." },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: "Could not submit your payment reference. Please try again." }, { status: 503 });
  }

  return NextResponse.json(
    {
      request: data,
      message: "Payment reference submitted! Access will activate once an admin verifies your payment.",
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
