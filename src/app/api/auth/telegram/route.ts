import { NextResponse } from "next/server";
import { isTelegramAdmin } from "@/lib/auth/require-admin";
import { validateTelegramInitData } from "@/lib/auth/telegram-init-data";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > 20_000) {
    return NextResponse.json({ error: "Request is too large." }, { status: 413 });
  }

  let initData: unknown;
  try {
    const bodyText = await request.text();
    if (bodyText.length > 20_000) {
      return NextResponse.json({ error: "Request is too large." }, { status: 413 });
    }
    const body: unknown = JSON.parse(bodyText);
    if (body && typeof body === "object") initData = (body as Record<string, unknown>).initData;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (typeof initData !== "string" || initData.length > 16_384) {
    return NextResponse.json({ error: "Telegram sign-in data is missing." }, { status: 400 });
  }

  try {
    const telegramUser = validateTelegramInitData(initData);
    if (!telegramUser) {
      return NextResponse.json({ error: "Telegram sign-in data is invalid or expired." }, { status: 401 });
    }

    const admin = createSupabaseAdminClient();
    const syntheticEmail = `telegram.${telegramUser.telegramId}@users.euee-prep.invalid`;

    const { data: existingProfile, error: profileLookupError } = await admin
      .from("users")
      .select("id, is_suspended")
      .eq("telegram_id", telegramUser.telegramId)
      .maybeSingle();
    if (profileLookupError) throw profileLookupError;
    if (existingProfile?.is_suspended) {
      return NextResponse.json({ error: "This account is suspended." }, { status: 403, headers: { "Cache-Control": "no-store" } });
    }

    let authUserId = existingProfile?.id;
    if (!authUserId) {
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email: syntheticEmail,
        email_confirm: true,
        user_metadata: { telegram_id: telegramUser.telegramId },
      });
      if (!createError) authUserId = created.user.id;
    }

    // The generated token is consumed immediately by Supabase Auth. It is never
    // sent to the browser or logged, and the browser receives only auth cookies.
    const { data: link, error: linkError } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email: syntheticEmail,
    });
    if (linkError) throw linkError;
    authUserId ??= link.user.id;

    const displayName = [telegramUser.firstName, telegramUser.lastName].filter(Boolean).join(" ");
    const { data: profile, error: upsertError } = await admin
      .from("users")
      .upsert(
        {
          id: authUserId,
          telegram_id: telegramUser.telegramId,
          display_name: displayName,
          username: telegramUser.username,
          locale: telegramUser.languageCode,
        },
        { onConflict: "telegram_id" },
      )
      .select("id, display_name, username")
      .single();
    if (upsertError) throw upsertError;

    const supabase = await createSupabaseServerClient();
    const { error: verifyError } = await supabase.auth.verifyOtp({
      token_hash: link.properties.hashed_token,
      type: "email",
    });
    if (verifyError) throw verifyError;

    return NextResponse.json(
      { user: { id: profile.id, displayName: profile.display_name ?? displayName, username: profile.username, isAdmin: isTelegramAdmin(telegramUser.telegramId) } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Sign-in could not be completed. Please try again." }, { status: 503 });
  }
}
