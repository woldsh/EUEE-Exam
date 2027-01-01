import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { AcademicStream } from "@/lib/supabase/database.types";
import { getStreamLabel } from "@/lib/streams";
import { isMissingSubscriptionTableError } from "@/lib/subscriptions";
import { createUserNotification } from "@/lib/notifications";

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
  stream = "both",
  planName,
  amountEtb,
  paymentMethod,
  transactionReference,
  receiptFile,
  dbSaved = true,
}: {
  requestId: string;
  studentName: string;
  studentUsername: string | null;
  studentTelegramId: string;
  courseName: string | null;
  stream?: AcademicStream;
  planName: string;
  amountEtb: number;
  paymentMethod: "telebirr" | "cbe";
  transactionReference: string;
  receiptFile: File | null;
  dbSaved?: boolean;
}): Promise<{ sentCount: number; failedCount: number; reason?: string }> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const adminIds = getAdminTelegramIds();
  if (!botToken) return { sentCount: 0, failedCount: 0, reason: "Missing TELEGRAM_BOT_TOKEN on server." };
  if (!adminIds.length) return { sentCount: 0, failedCount: 0, reason: "Missing TELEGRAM_ADMIN_IDS on server." };

  const methodLabel = paymentMethod === "telebirr" ? "Telebirr" : "CBE";
  const usernameDisplay = studentUsername ? `@${escapeHtml(studentUsername)}` : "No Username";
  const captionLines = [
    "🏦 <b>NEW PAYMENT REQUEST</b>",
    "",
    `👤 User ID: <code>${escapeHtml(studentTelegramId)}</code>`,
    `🗣 Name: <b>${escapeHtml(studentName)}</b>`,
    `🔗 Username: ${usernameDisplay}`,
    `🌊 Stream: <b>${escapeHtml(getStreamLabel(stream))}</b>`,
    courseName ? `📚 Course: ${escapeHtml(courseName)}` : null,
    `📦 Plan: <b>${escapeHtml(planName)}</b>`,
    `💰 Amount: <b>${amountEtb} ETB</b>`,
    `🏦 Method: <b>${methodLabel}</b>`,
    `🧾 Reference: <code>${escapeHtml(transactionReference)}</code>`,
    dbSaved ? `🔑 Request ID: <code>${escapeHtml(requestId.slice(0, 8))}</code>` : "⚠️ Note: Run DB migration to enable one-tap Approve",
  ].filter((line): line is string => line !== null);
  const caption = captionLines.join("\n").slice(0, 1024);

  const replyMarkup = dbSaved
    ? {
        inline_keyboard: [
          [
            { text: "✅ Approve Access", callback_data: `sub:approve:${requestId}` },
            { text: "❌ Reject", callback_data: `sub:reject:${requestId}` },
          ],
        ],
      }
    : undefined;

  let sentCount = 0;
  let failedCount = 0;
  let lastReason: string | undefined;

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
        if (replyMarkup) formData.append("reply_markup", JSON.stringify(replyMarkup));

        response = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
          method: "POST",
          body: formData,
          cache: "no-store",
        });

        // Fallback to sendDocument if Telegram rejects photo dimensions/format.
        if (!response.ok) {
          const errJson = (await response.json().catch(() => null)) as { description?: string } | null;
          lastReason = errJson?.description ?? `HTTP ${response.status}`;

          const docForm = new FormData();
          docForm.append("chat_id", adminChatId);
          docForm.append("document", new Blob([photoBytes], { type: photoType }), photoName);
          docForm.append("caption", caption);
          docForm.append("parse_mode", "HTML");
          if (replyMarkup) docForm.append("reply_markup", JSON.stringify(replyMarkup));

          response = await fetch(`https://api.telegram.org/bot${botToken}/sendDocument`, {
            method: "POST",
            body: docForm,
            cache: "no-store",
          });
        }
      } else {
        response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: adminChatId,
            text: caption,
            parse_mode: "HTML",
            ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
          }),
          cache: "no-store",
        });
      }

      if (response.ok) {
        sentCount += 1;
      } else {
        failedCount += 1;
        const errJson = (await response.json().catch(() => null)) as { description?: string } | null;
        lastReason = errJson?.description ?? `HTTP ${response.status}`;
        console.error("Telegram payment notify failed:", lastReason);
      }
    } catch (err) {
      failedCount += 1;
      lastReason = err instanceof Error ? err.message : "Network error";
      console.error("Telegram payment notify exception:", lastReason);
    }
  }

  return { sentCount, failedCount, ...(sentCount === 0 && lastReason ? { reason: lastReason } : {}) };
}

/**
 * Sends a direct Telegram notification to a student when their payment is approved or rejected.
 */
export async function notifyStudentPaymentDecision({
  admin,
  studentUserId,
  eventKey,
  studentTelegramId,
  action,
  planName,
  stream,
  expiresAt,
  receiptNumber,
  adminNote,
}: {
  admin?: AdminClient;
  studentUserId?: string;
  eventKey?: string;
  studentTelegramId: string | null | undefined;
  action: "approve" | "reject";
  planName: string;
  stream?: AcademicStream;
  expiresAt?: string | null;
  receiptNumber?: string | null;
  adminNote?: string | null;
}): Promise<void> {
  if (admin && studentUserId && eventKey) {
    const streamText = stream ? ` (${getStreamLabel(stream)})` : "";
    const message = action === "approve"
      ? `Your ${planName}${streamText} subscription is active${expiresAt ? ` until ${new Date(expiresAt).toLocaleDateString()}` : ""}.${receiptNumber ? ` Receipt: ${receiptNumber}.` : ""}`
      : `Your ${planName} payment request could not be verified.${adminNote ? ` ${adminNote}` : ""}`;
    try {
      await createUserNotification(admin, studentUserId, {
        type: action === "approve" ? "payment_approved" : "payment_rejected",
        title: action === "approve" ? "Payment approved" : "Payment not approved",
        message,
        href: action === "approve" ? "/profile" : "/subscribe",
        eventKey,
      });
    } catch (error) {
      console.error("Could not save payment decision notification:", error);
    }
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken || !studentTelegramId || !/^\d+$/.test(studentTelegramId)) return;

  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  const expiryText = expiresAt ? new Date(expiresAt).toLocaleDateString() : null;
  const streamText = stream ? ` (${getStreamLabel(stream)})` : "";

  const text =
    action === "approve"
      ? [
          "✅ <b>Payment Approved!</b>",
          `Your <b>${escapeHtml(planName)}${escapeHtml(streamText)}</b> subscription is now active.`,
          expiryText ? `Full access until: <b>${escapeHtml(expiryText)}</b>` : null,
          receiptNumber ? `Receipt number: <b>${escapeHtml(receiptNumber)}</b>` : null,
          "Open EUEE Exam to access all exams, full questions, and answers.",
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
      inline_keyboard: [[{ text: "🚀 Open EUEE Exam", web_app: { url: `${appUrl}/subjects` } }]],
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
        receipt_number?: string | null;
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
    .select("id, user_id, stream, plan_name, amount_etb, duration_days, status")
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
    .select("id, telegram_id")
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
      admin,
      studentUserId: existing.user_id,
      eventKey: `payment-decision:${requestId}:reject`,
      studentTelegramId,
      action: "reject",
      planName: data.plan_name,
      adminNote: cleanedNote,
    });

    return { ok: true, request: { ...data, receipt_number: null }, studentTelegramId };
  }

  // Approve: extend from active expiration of the same stream (or 'both') if user already has it.
  let startFrom = now;
  const { data: activeSub } = await admin
    .from("subscription_requests")
    .select("expires_at, stream")
    .eq("user_id", existing.user_id)
    .eq("status", "approved")
    .gt("expires_at", now.toISOString())
    .in("stream", existing.stream === "both" ? ["both"] : [existing.stream, "both"])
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

  let receiptNumber: string | null = null;
  const receiptResult = await admin
    .from("payment_receipts")
    .select("receipt_number")
    .eq("subscription_request_id", data.id)
    .maybeSingle();
  if (receiptResult.error) {
    console.error("Approved payment receipt could not be loaded:", receiptResult.error.message);
  } else {
    receiptNumber = receiptResult.data?.receipt_number ?? null;
  }

  await notifyStudentPaymentDecision({
    admin,
    studentUserId: existing.user_id,
    eventKey: `payment-decision:${requestId}:approve`,
    studentTelegramId,
    action: "approve",
    planName: data.plan_name,
    stream: existing.stream,
    expiresAt: data.expires_at,
    receiptNumber,
  });

  // Automatically credit 15% referral commission if this student was invited by another user.
  try {
    const { data: userRow } = await admin
      .from("users")
      .select("referred_by")
      .eq("id", existing.user_id)
      .maybeSingle();

    const referrerId = userRow?.referred_by ?? null;
    if (referrerId && referrerId !== existing.user_id) {
      const commission = Number((existing.amount_etb * 0.15).toFixed(2));
      if (commission > 0) {
        const earnRes = await admin
          .from("referral_earnings")
          .upsert(
            {
              referrer_id: referrerId,
              referred_user_id: existing.user_id,
              subscription_request_id: data.id,
              amount_etb: commission,
            },
            { onConflict: "subscription_request_id", ignoreDuplicates: true },
          )
          .select("id")
          .maybeSingle();

        if (earnRes.data) {
          const botToken = process.env.TELEGRAM_BOT_TOKEN;
          const { data: referrer } = await admin
            .from("users")
            .select("telegram_id")
            .eq("id", referrerId)
            .maybeSingle();
          if (botToken && referrer?.telegram_id) {
            await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                chat_id: referrer.telegram_id,
                text: `🎉 You earned <b>ETB ${commission.toFixed(2)}</b> in your EUEE Exam referral wallet from an approved payment!`,
                parse_mode: "HTML",
              }),
              cache: "no-store",
            }).catch(() => undefined);
          }
        }
      }
    }
  } catch {
    // Non-fatal: subscription approval already succeeded.
  }

  return { ok: true, request: { ...data, receipt_number: receiptNumber }, studentTelegramId };
}
