import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());

const token = process.env.TELEGRAM_BOT_TOKEN;
const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;

if (!token || !appUrl || !secret) {
  console.error("Set TELEGRAM_BOT_TOKEN, NEXT_PUBLIC_APP_URL, and TELEGRAM_WEBHOOK_SECRET in .env.local first.");
  process.exit(1);
}

if (!/^[A-Za-z0-9_-]{1,256}$/.test(secret)) {
  console.error("TELEGRAM_WEBHOOK_SECRET must use only letters, numbers, underscores, or hyphens.");
  process.exit(1);
}

async function callTelegram(method, body) {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok || !result.ok) {
    throw new Error(`Telegram ${method} failed: ${result.description ?? response.statusText}`);
  }
}

try {
  await callTelegram("setWebhook", {
    url: `${appUrl}/api/telegram/webhook`,
    secret_token: secret,
    allowed_updates: ["message", "callback_query", "inline_query"],
  });
  await callTelegram("setChatMenuButton", {
    menu_button: {
      type: "web_app",
      text: "Open App",
      web_app: { url: `${appUrl}/subjects` },
    },
  });
  console.log("Telegram webhook and Mini App menu button are configured.");
} catch (error) {
  console.error(error instanceof Error ? error.message : "Telegram setup failed.");
  process.exit(1);
}
