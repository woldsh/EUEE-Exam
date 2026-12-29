import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { isTelegramAdmin } from "@/lib/auth/require-admin";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { processSubscriptionDecision } from "@/lib/telegram-payments";

type TelegramMessage = {
  message_id?: number;
  text?: string;
  caption?: string;
  chat?: { id?: number };
};

type TelegramCallbackQuery = {
  id?: string;
  data?: string;
  from?: { id?: number; first_name?: string; username?: string };
  message?: TelegramMessage;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validWebhookSecret(received: string | null, expected: string | undefined) {
  if (!received || !expected) return false;
  const receivedBuffer = Buffer.from(received);
  const expectedBuffer = Buffer.from(expected);
  return receivedBuffer.length === expectedBuffer.length && timingSafeEqual(receivedBuffer, expectedBuffer);
}

async function telegramCall(botToken: string, method: string, body: Record<string, unknown>) {
  try {
    return await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  if (!validWebhookSecret(request.headers.get("x-telegram-bot-api-secret-token"), process.env.TELEGRAM_WEBHOOK_SECRET)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  if (!botToken || !appUrl) return NextResponse.json({ error: "Bot is not configured." }, { status: 503 });

  let message: TelegramMessage | undefined;
  let callbackQuery: TelegramCallbackQuery | undefined;

  try {
    const update: unknown = await request.json();
    if (update && typeof update === "object") {
      const record = update as Record<string, unknown>;
      if (record.message && typeof record.message === "object") {
        message = record.message as TelegramMessage;
      }
      if (record.callback_query && typeof record.callback_query === "object") {
        callbackQuery = record.callback_query as TelegramCallbackQuery;
      }
    }
  } catch {
    return NextResponse.json({ error: "Invalid update." }, { status: 400 });
  }

  // Handle inline Approve / Reject buttons sent with payment receipt screenshots.
  if (callbackQuery?.id && callbackQuery.data?.startsWith("sub:")) {
    const fromId = callbackQuery.from?.id ? String(callbackQuery.from.id) : null;
    if (!isTelegramAdmin(fromId)) {
      await telegramCall(botToken, "answerCallbackQuery", {
        callback_query_id: callbackQuery.id,
        text: "Only admins can approve or reject payments.",
        show_alert: true,
      });
      return NextResponse.json({ ok: true });
    }

    const parts = callbackQuery.data.split(":");
    const action = parts[1];
    const requestId = parts[2];

    if ((action !== "approve" && action !== "reject") || !requestId || !UUID_PATTERN.test(requestId)) {
      await telegramCall(botToken, "answerCallbackQuery", {
        callback_query_id: callbackQuery.id,
        text: "Invalid payment action.",
        show_alert: true,
      });
      return NextResponse.json({ ok: true });
    }

    const admin = createSupabaseAdminClient();
    let reviewerUserId: string | null = null;
    if (fromId) {
      const { data: reviewer } = await admin.from("users").select("id").eq("telegram_id", fromId).maybeSingle();
      reviewerUserId = reviewer?.id ?? null;
    }

    const result = await processSubscriptionDecision(admin, {
      requestId,
      action,
      reviewerUserId,
      adminNote: action === "approve" ? "Approved via Telegram bot" : "Rejected via Telegram bot",
    });

    if (!result.ok) {
      await telegramCall(botToken, "answerCallbackQuery", {
        callback_query_id: callbackQuery.id,
        text: result.error,
        show_alert: true,
      });
      return NextResponse.json({ ok: true });
    }

    const expiryLabel = result.request.expires_at
      ? new Date(result.request.expires_at).toLocaleDateString()
      : null;
    const statusLine =
      action === "approve"
        ? `\n\n✅ APPROVED${expiryLabel ? ` (until ${expiryLabel})` : ""}`
        : "\n\n❌ REJECTED";

    await telegramCall(botToken, "answerCallbackQuery", {
      callback_query_id: callbackQuery.id,
      text: action === "approve" ? "Access approved & student notified!" : "Payment rejected & student notified.",
      show_alert: false,
    });

    const chatId = callbackQuery.message?.chat?.id;
    const messageId = callbackQuery.message?.message_id;
    if (chatId && messageId) {
      const isPhotoCaption = typeof callbackQuery.message?.caption === "string";
      const originalBody = (isPhotoCaption ? callbackQuery.message?.caption : callbackQuery.message?.text) ?? "";
      const updatedBody = `${originalBody}${statusLine}`;

      if (isPhotoCaption) {
        await telegramCall(botToken, "editMessageCaption", {
          chat_id: chatId,
          message_id: messageId,
          caption: updatedBody.slice(0, 1024),
          reply_markup: { inline_keyboard: [] },
        });
      } else {
        await telegramCall(botToken, "editMessageText", {
          chat_id: chatId,
          message_id: messageId,
          text: updatedBody.slice(0, 4096),
          reply_markup: { inline_keyboard: [] },
        });
      }
    }

    return NextResponse.json({ ok: true });
  }

  // Handle /start command (including optional referral parameter: /start ref_<telegramId>).
  const chatId = message?.chat?.id;
  const text = message?.text?.trim() ?? "";
  if (!Number.isSafeInteger(chatId) || !text.startsWith("/start")) {
    return NextResponse.json({ ok: true });
  }

  const refMatch = text.match(/^\/start\s+(?:ref_)?(\d+)$/);
  if (refMatch) {
    const referrerTelegramId = refMatch[1];
    const currentTelegramId = String(chatId);
    if (referrerTelegramId !== currentTelegramId) {
      try {
        const admin = createSupabaseAdminClient();
        const [{ data: referrer }, { data: currentUser }] = await Promise.all([
          admin.from("users").select("id").eq("telegram_id", referrerTelegramId).maybeSingle(),
          admin.from("users").select("id, referred_by").eq("telegram_id", currentTelegramId).maybeSingle(),
        ]);
        if (referrer && currentUser && !currentUser.referred_by) {
          await admin
            .from("users")
            .update({ referred_by: referrer.id })
            .eq("id", currentUser.id);
        }
      } catch {
        // Non-fatal: still send welcome message.
      }
    }
  }

  const telegramResponse = await telegramCall(botToken, "sendMessage", {
    chat_id: chatId,
    text: "🎓 Welcome to EUEE Exam!\n\nYour preparation starts here.\n\nPractice past EUEE exam questions, study by stream and topic, and test your knowledge with exam simulations.\n\nOne Goal. Focused Preparation. Your Best Result.",
    reply_markup: {
      inline_keyboard: [
        [{ text: "🚀 Start Preparing", web_app: { url: `${appUrl}/subjects` } }],
        [{ text: "📢 Join Channel", url: "https://t.me/EUEEExam" }],
      ],
    },
  });

  if (!telegramResponse?.ok) {
    return NextResponse.json({ error: "Could not send the welcome message." }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
