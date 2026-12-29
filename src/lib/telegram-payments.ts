import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isMissingSubscriptionTableError } from "@/lib/subscriptions";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

export function getAdminTelegramIds(): string[] {
  return (process.env.TELEGRAM_ADMIN_IDS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter((value) => /^\d+$/.test(value));
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/**
 * Forwards a payment receipt screenshot (and/or details) directly to admin Telegram chats
 * using the Bot API WITHOUT storing the image in the database or storage.
 */
export async function notifyAdminsOfPaymentRequest({
  requestId,
  studentName,
  studentUsername,
  studentTelegramId,
  courseName,
  planName,
  amountEtb,
  paymentMethod,
  transactionReference,
  receiptFile,
}: {
  requestId: string;
  studentName: string;
  studentUsername: string | null;
  studentTelegramId: string;
  courseName: string | null;
  planName: string;
  amountEtb: number;
  paymentMethod: "telebirr" | "cbe";
  transactionReference: string;
  receiptFile: File | null;
}): Promise<{ sentCount: number; failedCount: number; reason?: string }> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const adminIds = getAdminTelegramIds();
  if (!botToken) return { sentCount: 0, failedCount: 0, reason: "Missing TELEGRAM_BOT_TOKEN" };
  if (!adminIds.length) return { sentCount: 0, failedCount: 0, reason: "Missing TELEGRAM_ADMIN_IDS" };

  const methodLabel = paymentMethod === "telebirr" ? "Telebirr" : "CBE";
  const userHandle = studentUsername ? ` (@${escapeHtml(studentUsername)})` : "";
  const captionLines = [
    "💳 <b>New Payment Request</b>",
    `👤 Student: <b>${escapeHtml(studentName)}</b>${userHandle}`,
    `🆔 Telegram ID: <code>${escapeHtml(studentTelegramId)}</code>`,
    courseName ? `📚 Course: ${escapeHtml(courseName)}` : null,
    `📦 Plan: <b>${escapeHtml(planName)}</b> — <b>ETB ${amountEtb}</b>`,
    `🏦 Method: <b>${methodLabel}</b>`,
    `🧾 Reference: <code>${escapeHtml(transactionReference)}</code>`,
    `🔑 Request ID: <code>${escapeHtml(requestId.slice(0, 8))}</code>`,
  ].filter(Boolean);
  const caption = captionLines.join("\n");

  const replyMarkup = {
    inline_keyboard: [
      [
        { text: "✅ Approve Access", callback_data: `sub:approve:${requestId}` },
        { text: "❌ Reject", callback_data: `sub:reject:${requestId}` },
      ],
    ],
  };

  let sentCount = 0;
  let failedCount = 0;

  // Read image bytes once in memory (never written to disk or database).
  const photoBytes = receiptFile ? new Uint8Array(await receiptFile.arrayBuffer()) : null;
  const photoType = receiptFile?.type || "image/jpeg";
  const photoName = receiptFile?.name || "receipt.jpg";

  for (const adminChatId of adminIds) {
    try {
      let response: Response;
      if (photoBytes) {
        const formData = new FormData();
        formData.append("chat_id", adminChatId);
        formData.append("photo", new Blob([photoBytes], { type: photoType }), photoName);
        formData.append("caption", caption);
        formData.append("parse_mode", "HTML");
        formData.append("reply_markup", JSON.stringify(replyMarkup));

        response = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
          method: "POST",
          body: formData,
          cache: "no-store",
        });
      } else {
        response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: adminChatId,
            text: caption,
            parse_mode: "HTML",
            reply_markup: replyMarkup,
          }),
          cache: "no-store",
        });
      }

      if (response.ok) sentCount += 1;
      else failedCount += 1;
    } catch {
      failedCount += 1;
    }
  }

  return { sentCount, failedCount };
}

/**
 * Sends a direct Telegram notification to a student when their payment is approved or rejected.
 */
export async function notifyStudentPaymentDecision({
  studentTelegramId,
  action,
  planName,
  expiresAt,
  adminNote,
}: {
  studentTelegramId: string | null | undefined;
  action: "approve" | "reject";
  planName: string;
  expiresAt?: string | null;
  adminNote?: string | null;
}): Promise<void> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken || !studentTelegramId || !/^\d+$/.test(studentTelegramId)) return;

  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  const expiryText = expiresAt ? new Date(expiresAt).toLocaleDateString() : null;

  const text =
    action === "approve"
      ? [
          "✅ <b>Payment Approved!</b>",
          `Your <b>${escapeHtml(planName)}</b> subscription is now active.`,
          expiryText ? `Full access until: <b>${escapeHtml(expiryText)}</b>` : null,
          "Open EUEE Prep to access all exams, full questions, and answers.",
        ]
          .filter(Boolean)
          .join("\n")
      : [
          "❌ <b>Payment Not Approved</b>",
          `Your <b>${escapeHtml(planName)}</b> payment request could not be verified.`,
          adminNote ? `Note: ${escapeHtml(adminNote)}` : null,
          "Please double-check your receipt and submit again, or contact support.",
        ]
          .filter(Boolean)
          .join("\n");

  const payload: Record<string, unknown> = {
    chat_id: studentTelegramId,
    text,
    parse_mode: "HTML",
  };
  if (action === "approve" && appUrl) {
    payload.reply_markup = {
      inline_keyboard: [[{ text: "🚀 Open EUEE Prep", web_app: { url: `${appUrl}/subjects` } }]],
    };
  }

  try {
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
    });
  } catch {
    // Non-fatal: DB status update already succeeded.
  }
}

export type DecisionResult =
  | {
      ok: true;
      request: {
        id: string;
        status: "pending" | "approved" | "rejected";
        plan_name: string;
        amount_etb: number;
        starts_at: string | null;
        expires_at: string | null;
        reviewed_at: string | null;
        admin_note: string | null;
      };
      studentTelegramId: string | null;
    }
  | { ok: false; status: number; error: string };

/**
 * Shared server-side approval/rejection logic reused by both the Admin web dashboard
 * and Telegram bot inline Approve/Reject buttons.
 */
export async function processSubscriptionDecision(
  admin: AdminClient,
  {
    requestId,
    action,
    reviewerUserId,
    adminNote,
  }: {
    requestId: string;
    action: "approve" | "reject";
    reviewerUserId: string | null;
    adminNote?: string | null;
  },
): Promise<DecisionResult> {
  const { data: existing, error: fetchError } = await admin
    .from("subscription_requests")
    .select("id, user_id, plan_name, amount_etb, duration_days, status")
    .eq("id", requestId)
    .maybeSingle();

  if (fetchError) {
    if (isMissingSubscriptionTableError(fetchError)) {
      return { ok: false, status: 503, error: "Run the subscriptions database migration first." };
    }
    return { ok: false, status: 503, error: "Subscription request could not be checked." };
  }
  if (!existing) {
    return { ok: false, status: 404, error: "Subscription request not found." };
  }

  const { data: student } = await admin
    .from("users")
    .select("telegram_id")
    .eq("id", existing.user_id)
    .maybeSingle();
  const studentTelegramId = student?.telegram_id ?? null;

  const now = new Date();
  const cleanedNote = adminNote?.trim().slice(0, 300) || null;

  if (action === "reject") {
    const { data, error } = await admin
      .from("subscription_requests")
      .update({
        status: "rejected",
        admin_note: cleanedNote,
        reviewed_by: reviewerUserId,
        reviewed_at: now.toISOString(),
        expires_at: null,
      })
      .eq("id", requestId)
      .select("id, status, plan_name, amount_etb, starts_at, expires_at, reviewed_at, admin_note")
      .single();

    if (error || !data) {
      return { ok: false, status: 503, error: "Could not reject this request." };
    }

    await notifyStudentPaymentDecision({
      studentTelegramId,
      action: "reject",
      planName: data.plan_name,
      adminNote: cleanedNote,
    });

    return { ok: true, request: data, studentTelegramId };
  }

  // Approve: extend from active expiration if user already has access.
  let startFrom = now;
  const { data: activeSub } = await admin
    .from("subscription_requests")
    .select("expires_at")
    .eq("user_id", existing.user_id)
    .eq("status", "approved")
    .gt("expires_at", now.toISOString())
    .order("expires_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (activeSub?.expires_at) {
    const activeEnd = new Date(activeSub.expires_at);
    if (activeEnd > now) startFrom = activeEnd;
  }

  const expiresAt = new Date(startFrom.getTime() + existing.duration_days * 24 * 60 * 60 * 1000);

  const { data, error } = await admin
    .from("subscription_requests")
    .update({
      status: "approved",
      admin_note: cleanedNote,
      reviewed_by: reviewerUserId,
      reviewed_at: now.toISOString(),
      starts_at: now.toISOString(),
      expires_at: expiresAt.toISOString(),
    })
    .eq("id", requestId)
    .select("id, status, plan_name, amount_etb, starts_at, expires_at, reviewed_at, admin_note")
    .single();

  if (error || !data) {
    return { ok: false, status: 503, error: "Could not approve this payment." };
  }

  await notifyStudentPaymentDecision({
    studentTelegramId,
    action: "approve",
    planName: data.plan_name,
    expiresAt: data.expires_at,
  });

  return { ok: true, request: data, studentTelegramId };
}
