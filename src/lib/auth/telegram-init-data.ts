import { createHmac, timingSafeEqual } from "node:crypto";

export type VerifiedTelegramUser = {
  telegramId: string;
  firstName: string;
  lastName: string | null;
  username: string | null;
  languageCode: string | null;
  authDate: number;
};

const MAX_INIT_DATA_AGE_SECONDS = 10 * 60;
const MAX_FUTURE_SKEW_SECONDS = 30;
const MAX_INIT_DATA_LENGTH = 16_384;

function getBotToken(): string {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("Telegram authentication is not configured.");
  return token;
}

export function validateTelegramInitData(initData: string, nowSeconds = Math.floor(Date.now() / 1000)): VerifiedTelegramUser | null {
  if (initData.length === 0 || initData.length > MAX_INIT_DATA_LENGTH) return null;

  const params = new URLSearchParams(initData);
  const values = [...params.entries()];
  const keys = new Set(values.map(([key]) => key));
  if (keys.size !== values.length || params.getAll("hash").length !== 1) return null;

  const receivedHash = params.get("hash");
  if (!receivedHash || !/^[a-f0-9]{64}$/i.test(receivedHash)) return null;

  const dataCheckString = values
    .filter(([key]) => key !== "hash")
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secretKey = createHmac("sha256", "WebAppData").update(getBotToken()).digest();
  const expectedHash = createHmac("sha256", secretKey).update(dataCheckString).digest();
  const suppliedHash = Buffer.from(receivedHash, "hex");
  if (suppliedHash.length !== expectedHash.length || !timingSafeEqual(suppliedHash, expectedHash)) return null;

  const authDateRaw = params.get("auth_date");
  const authDate = authDateRaw ? Number(authDateRaw) : Number.NaN;
  if (!Number.isSafeInteger(authDate)) return null;
  if (authDate > nowSeconds + MAX_FUTURE_SKEW_SECONDS || nowSeconds - authDate > MAX_INIT_DATA_AGE_SECONDS) return null;

  const userRaw = params.get("user");
  if (!userRaw) return null;

  try {
    const user: unknown = JSON.parse(userRaw);
    if (!user || typeof user !== "object") return null;
    const record = user as Record<string, unknown>;
    if (typeof record.id !== "number" || !Number.isSafeInteger(record.id) || record.id <= 0) return null;
    if (typeof record.first_name !== "string" || record.first_name.trim().length === 0) return null;

    return {
      telegramId: String(record.id),
      firstName: record.first_name.trim().slice(0, 64),
      lastName: typeof record.last_name === "string" ? record.last_name.trim().slice(0, 64) || null : null,
      username: typeof record.username === "string" ? record.username.trim().slice(0, 64) || null : null,
      languageCode: typeof record.language_code === "string" ? record.language_code.slice(0, 16) : null,
      authDate,
    };
  } catch {
    return null;
  }
}
