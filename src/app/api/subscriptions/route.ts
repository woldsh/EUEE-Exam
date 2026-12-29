import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { getPlanByCode, isMissingSubscriptionTableError, isPaymentMethod } from "@/lib/subscriptions";
import { getUserAccessStatus } from "@/lib/subscriptions-server";
import { notifyAdminsOfPaymentRequest } from "@/lib/telegram-payments";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/jpg"]);
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024; // 5 MB (Telegram photo limit is 10 MB)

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

  let planCodeRaw: unknown = null;
  let paymentMethodRaw: unknown = null;
  let transactionRefRaw = "";
  let subjectSlugRaw = "";
  let subjectIdRaw = "";
  let receiptFile: File | null = null;

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json({ error: "Could not read uploaded form data." }, { status: 400 });
    }
    planCodeRaw = formData.get("planCode");
    paymentMethodRaw = formData.get("paymentMethod");
    const refVal = formData.get("transactionReference");
    transactionRefRaw = typeof refVal === "string" ? refVal.trim() : "";
    const slugVal = formData.get("subjectSlug");
    subjectSlugRaw = typeof slugVal === "string" ? slugVal.trim().toLowerCase() : "";
    const idVal = formData.get("subjectId");
    subjectIdRaw = typeof idVal === "string" ? idVal.trim() : "";

    const maybeFile = formData.get("receipt");
    if (maybeFile instanceof File && maybeFile.size > 0) {
      if (maybeFile.size > MAX_RECEIPT_BYTES) {
        return NextResponse.json({ error: "Receipt image must be 5 MB or smaller." }, { status: 413 });
      }
      const lowerType = maybeFile.type.toLowerCase();
      if (lowerType && !ALLOWED_IMAGE_TYPES.has(lowerType)) {
        return NextResponse.json(
          { error: "Upload a JPG, PNG, or WebP screenshot image." },
          { status: 400 },
        );
      }
      receiptFile = maybeFile;
    }
  } else {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }
    if (!isRecord(body)) {
      return NextResponse.json({ error: "Invalid subscription request." }, { status: 400 });
    }
    planCodeRaw = body.planCode;
    paymentMethodRaw = body.paymentMethod;
    transactionRefRaw = typeof body.transactionReference === "string" ? body.transactionReference.trim() : "";
    subjectSlugRaw = typeof body.subjectSlug === "string" ? body.subjectSlug.trim().toLowerCase() : "";
    subjectIdRaw = typeof body.subjectId === "string" ? body.subjectId.trim() : "";
  }

  const plan = getPlanByCode(planCodeRaw);
  if (!plan) {
    return NextResponse.json({ error: "Choose Monthly, Quarterly, or Yearly plan." }, { status: 400 });
  }

  if (!isPaymentMethod(paymentMethodRaw)) {
    return NextResponse.json({ error: "Payment method must be Telebirr or CBE." }, { status: 400 });
  }

  // Require at least a receipt screenshot OR a transaction reference.
  if (!receiptFile && transactionRefRaw.length < 3) {
    return NextResponse.json(
      { error: "Attach your receipt screenshot image or enter your transaction reference." },
      { status: 400 },
    );
  }
  if (transactionRefRaw.length > 100) {
    return NextResponse.json(
      { error: "Transaction reference must be 100 characters or fewer." },
      { status: 400 },
    );
  }

  const finalReference =
    transactionRefRaw.length >= 3
      ? transactionRefRaw
      : `RECEIPT-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString("hex").toUpperCase()}`;

  const { admin, userId } = check.context;
  let subjectId: string | null = null;
  let courseName: string | null = null;
  if (subjectSlugRaw) {
    const { data: subject } = await admin
      .from("subjects")
      .select("id, name")
      .eq("slug", subjectSlugRaw)
      .maybeSingle();
    subjectId = subject?.id ?? null;
    courseName = subject?.name ?? null;
  } else if (subjectIdRaw && UUID_PATTERN.test(subjectIdRaw)) {
    const { data: subject } = await admin
      .from("subjects")
      .select("id, name")
      .eq("id", subjectIdRaw)
      .maybeSingle();
    subjectId = subject?.id ?? null;
    courseName = subject?.name ?? null;
  }

  const { data: studentProfile } = await admin
    .from("users")
    .select("display_name, username, telegram_id")
    .eq("id", userId)
    .maybeSingle();

  // Only text metadata is stored in Supabase. The receipt image is NEVER saved to DB/Storage.
  const { data, error } = await admin
    .from("subscription_requests")
    .insert({
      user_id: userId,
      subject_id: subjectId,
      plan_code: plan.code,
      plan_name: plan.name,
      amount_etb: plan.amountEtb,
      duration_days: plan.durationDays,
      payment_method: paymentMethodRaw,
      transaction_reference: finalReference,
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
    return NextResponse.json({ error: "Could not submit your payment request. Please try again." }, { status: 503 });
  }

  // Forward the receipt screenshot & inline Approve/Reject buttons straight to the admin Telegram bot chat.
  const notifyResult = await notifyAdminsOfPaymentRequest({
    requestId: data.id,
    studentName: studentProfile?.display_name || "Student",
    studentUsername: studentProfile?.username ?? null,
    studentTelegramId: studentProfile?.telegram_id ?? "unknown",
    courseName,
    planName: plan.name,
    amountEtb: plan.amountEtb,
    paymentMethod: paymentMethodRaw,
    transactionReference: finalReference,
    receiptFile,
  });

  if (receiptFile && notifyResult.sentCount === 0) {
    return NextResponse.json(
      {
        request: data,
        sentToBot: false,
        message:
          "Request saved, but the bot could not forward the screenshot right now. Please make sure you started the bot chat and TELEGRAM_ADMIN_IDS is configured.",
      },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    {
      request: data,
      sentToBot: notifyResult.sentCount > 0,
      message: receiptFile
        ? "Receipt screenshot sent to admin on Telegram! Your full access will unlock right after approval."
        : "Payment reference submitted! Access will activate right after admin verification.",
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
