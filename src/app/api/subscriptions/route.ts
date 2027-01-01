import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { getLivePlanByCode } from "@/lib/plans-server";
import { inferStreamFromSlug, isAcademicStream } from "@/lib/streams";
import type { AcademicStream } from "@/lib/supabase/database.types";
import { isMissingSubscriptionTableError, isPaymentMethod } from "@/lib/subscriptions";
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
  let streamRaw: unknown = null;
  let transactionRefRaw = "";
  let subjectSlugRaw = "";
  let subjectIdRaw = "";
  let resubmissionIdRaw = "";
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
    streamRaw = formData.get("stream");
    const refVal = formData.get("transactionReference");
    transactionRefRaw = typeof refVal === "string" ? refVal.trim() : "";
    const slugVal = formData.get("subjectSlug");
    subjectSlugRaw = typeof slugVal === "string" ? slugVal.trim().toLowerCase() : "";
    const idVal = formData.get("subjectId");
    subjectIdRaw = typeof idVal === "string" ? idVal.trim() : "";
    const resubmissionVal = formData.get("resubmissionOf");
    resubmissionIdRaw = typeof resubmissionVal === "string" ? resubmissionVal.trim() : "";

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
    streamRaw = body.stream;
    transactionRefRaw = typeof body.transactionReference === "string" ? body.transactionReference.trim() : "";
    subjectSlugRaw = typeof body.subjectSlug === "string" ? body.subjectSlug.trim().toLowerCase() : "";
    subjectIdRaw = typeof body.subjectId === "string" ? body.subjectId.trim() : "";
    resubmissionIdRaw = typeof body.resubmissionOf === "string" ? body.resubmissionOf.trim() : "";
  }

  const { admin, userId } = check.context;
  if (resubmissionIdRaw && !UUID_PATTERN.test(resubmissionIdRaw)) {
    return NextResponse.json({ error: "Invalid rejected payment request ID." }, { status: 400 });
  }

  let rejectedRequest: { id: string; transaction_reference: string } | null = null;
  if (resubmissionIdRaw) {
    const { data, error } = await admin
      .from("subscription_requests")
      .select("id, transaction_reference")
      .eq("id", resubmissionIdRaw)
      .eq("user_id", userId)
      .eq("status", "rejected")
      .maybeSingle();
    if (error) return NextResponse.json({ error: "Rejected request could not be checked." }, { status: 503 });
    if (!data) return NextResponse.json({ error: "Only your rejected payment request can be resubmitted." }, { status: 404 });
    rejectedRequest = data;
    if (transactionRefRaw && transactionRefRaw.toLowerCase() !== data.transaction_reference.toLowerCase()) {
      return NextResponse.json({ error: "A resubmission must use the original transaction reference." }, { status: 400 });
    }
    if (!receiptFile) {
      return NextResponse.json({ error: "Please attach the receipt screenshot again for verification." }, { status: 400 });
    }
    if (!transactionRefRaw) transactionRefRaw = data.transaction_reference;
  }

  const plan = await getLivePlanByCode(admin, planCodeRaw);
  if (!plan) {
    return NextResponse.json({ error: "Choose Monthly, Quarterly, or Yearly plan." }, { status: 400 });
  }

  if (!isPaymentMethod(paymentMethodRaw)) {
    return NextResponse.json({ error: "Payment method must be Telebirr or CBE." }, { status: 400 });
  }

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
  let subjectId: string | null = null;
  let courseName: string | null = null;
  let courseStream: AcademicStream | null = null;
  if (subjectSlugRaw) {
    const { data: subject } = await admin
      .from("subjects")
      .select("id, name, slug, stream")
      .eq("slug", subjectSlugRaw)
      .maybeSingle();
    subjectId = subject?.id ?? null;
    courseName = subject?.name ?? null;
    if (subject) {
      courseStream = isAcademicStream(subject.stream) ? subject.stream : inferStreamFromSlug(subject.slug);
    }
  } else if (subjectIdRaw && UUID_PATTERN.test(subjectIdRaw)) {
    const { data: subject } = await admin
      .from("subjects")
      .select("id, name, slug, stream")
      .eq("id", subjectIdRaw)
      .maybeSingle();
    subjectId = subject?.id ?? null;
    courseName = subject?.name ?? null;
    if (subject) {
      courseStream = isAcademicStream(subject.stream) ? subject.stream : inferStreamFromSlug(subject.slug);
    }
  }

  // Determine the exact requested stream (single stream: natural-science or social-science).
  const selectedStream: AcademicStream =
    streamRaw === "natural-science" || streamRaw === "social-science"
      ? streamRaw
      : courseStream === "natural-science" || courseStream === "social-science"
        ? courseStream
        : "natural-science";

  const { data: studentProfile } = await admin
    .from("users")
    .select("display_name, username, telegram_id")
    .eq("id", userId)
    .maybeSingle();

  // Save ONLY text metadata to Supabase (never the receipt image!).
  // If the migration hasn't been pushed yet, still forward the screenshot to the Telegram bot!
  let savedRow: {
    id: string;
    plan_code: string;
    plan_name: string;
    amount_etb: number;
    duration_days: number;
    payment_method: string;
    transaction_reference: string;
    status: string;
    created_at: string;
  } | null = null;
  let migrationMissing = false;

  const { data, error } = await admin
    .from("subscription_requests")
    .insert({
      user_id: userId,
      subject_id: subjectId,
      stream: selectedStream,
      plan_code: plan.code,
      plan_name: plan.name,
      amount_etb: plan.amountEtb,
      duration_days: plan.durationDays,
      payment_method: paymentMethodRaw,
      transaction_reference: finalReference,
      resubmission_of: rejectedRequest?.id ?? null,
      status: "pending",
    })
    .select("id, stream, plan_code, plan_name, amount_etb, duration_days, payment_method, transaction_reference, status, created_at")
    .single();

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "This transaction reference has already been submitted. Keep your receipt and wait for admin verification." },
        { status: 409 },
      );
    }
    if (isMissingSubscriptionTableError(error)) {
      migrationMissing = true;
    } else {
      return NextResponse.json({ error: "Could not submit your payment request. Please try again." }, { status: 503 });
    }
  } else {
    savedRow = data;
  }

  // Always forward the receipt screenshot & details straight to the admin Telegram bot chat.
  const notifyResult = await notifyAdminsOfPaymentRequest({
    requestId: savedRow?.id ?? `TEMP-${Date.now()}`,
    studentName: studentProfile?.display_name || "Student",
    studentUsername: studentProfile?.username ?? null,
    studentTelegramId: studentProfile?.telegram_id ?? "unknown",
    courseName,
    stream: selectedStream,
    planName: plan.name,
    amountEtb: plan.amountEtb,
    paymentMethod: paymentMethodRaw,
    transactionReference: finalReference,
    receiptFile,
    dbSaved: Boolean(savedRow),
  });

  if (migrationMissing) {
    if (notifyResult.sentCount > 0) {
      return NextResponse.json(
        {
          request: null,
          sentToBot: true,
          migrationMissing: true,
          message:
            "Receipt screenshot sent to admin on Telegram, but the database migration is pending. Apply all Supabase migrations to enable saved requests, receipts, and audit history.",
        },
        { status: 201, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      {
        error: `Database migration pending AND bot forwarding failed${
          notifyResult.reason ? `: ${notifyResult.reason}` : "."
        } Run npx supabase db push --remote and check TELEGRAM_BOT_TOKEN / TELEGRAM_ADMIN_IDS.`,
      },
      { status: 503 },
    );
  }

  if (notifyResult.sentCount === 0) {
    return NextResponse.json(
      {
        request: savedRow,
        sentToBot: false,
        message: `Request saved to Admin pending list, but Telegram bot could not send the screenshot${
          notifyResult.reason ? ` (${notifyResult.reason})` : ""
        }. Make sure admin started the bot chat and TELEGRAM_ADMIN_IDS is set.`,
      },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    {
      request: savedRow,
      sentToBot: true,
      message: receiptFile
        ? "Receipt screenshot sent to admin on Telegram and added to pending approvals!"
        : "Payment reference submitted and sent to admin on Telegram!",
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
