import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type AdminContext = {
  userId: string;
  telegramId: string;
  admin: ReturnType<typeof createSupabaseAdminClient>;
};

export type AdminCheck = { ok: true; context: AdminContext } | { ok: false; response: NextResponse };

export function isTelegramAdmin(telegramId: string | null | undefined) {
  if (!telegramId) return false;
  const allowedIds = (process.env.TELEGRAM_ADMIN_IDS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  return allowedIds.includes(telegramId);
}

export async function requireAdmin(): Promise<AdminCheck> {
  if (!process.env.TELEGRAM_ADMIN_IDS?.trim()) {
    return { ok: false, response: NextResponse.json({ error: "Admin access is not configured." }, { status: 503 }) };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) {
      return { ok: false, response: NextResponse.json({ error: "Sign in through Telegram first." }, { status: 401 }) };
    }

    const admin = createSupabaseAdminClient();
    const { data: profile, error } = await admin
      .from("users")
      .select("id, telegram_id, is_suspended")
      .eq("id", authData.user.id)
      .maybeSingle();
    if (error || !profile) {
      return { ok: false, response: NextResponse.json({ error: "Your student profile could not be checked." }, { status: 503 }) };
    }
    if (profile.is_suspended) {
      return { ok: false, response: NextResponse.json({ error: "This account is suspended." }, { status: 403 }) };
    }
    if (!isTelegramAdmin(profile.telegram_id)) {
      return { ok: false, response: NextResponse.json({ error: "Admin access is not allowed for this account." }, { status: 403 }) };
    }

    return { ok: true, context: { userId: authData.user.id, telegramId: profile.telegram_id, admin } };
  } catch {
    return { ok: false, response: NextResponse.json({ error: "Admin access is temporarily unavailable." }, { status: 503 }) };
  }
}
