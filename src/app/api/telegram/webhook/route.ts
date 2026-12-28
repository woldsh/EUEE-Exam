import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

type TelegramMessage = {
  text?: string;
  chat?: { id?: number };
};

function validWebhookSecret(received: string | null, expected: string | undefined) {
  if (!received || !expected) return false;
  const receivedBuffer = Buffer.from(received);
  const expectedBuffer = Buffer.from(expected);
  return receivedBuffer.length === expectedBuffer.length && timingSafeEqual(receivedBuffer, expectedBuffer);
}

export async function POST(request: Request) {
  if (!validWebhookSecret(request.headers.get("x-telegram-bot-api-secret-token"), process.env.TELEGRAM_WEBHOOK_SECRET)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  if (!botToken || !appUrl) return NextResponse.json({ error: "Bot is not configured." }, { status: 503 });

  let message: TelegramMessage | undefined;
  try {
    const update: unknown = await request.json();
    if (update && typeof update === "object") {
      const candidate = (update as Record<string, unknown>).message;
      if (candidate && typeof candidate === "object") message = candidate as TelegramMessage;
    }
  } catch {
    return NextResponse.json({ error: "Invalid update." }, { status: 400 });
  }

  const chatId = message?.chat?.id;
  if (!Number.isSafeInteger(chatId) || !message?.text?.trim().startsWith("/start")) {
    return NextResponse.json({ ok: true });
  }

  const telegramResponse = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: "🎓 Welcome to EUEE Prep!\n\nYour preparation starts here. Explore subjects, find past exams, and build your confidence one question at a time.",
      reply_markup: {
        inline_keyboard: [[{ text: "🚀 Start Preparing", web_app: { url: `${appUrl}/subjects` } }]],
      },
    }),
    cache: "no-store",
  });

  if (!telegramResponse.ok) return NextResponse.json({ error: "Could not send the welcome message." }, { status: 502 });
  return NextResponse.json({ ok: true });
}
