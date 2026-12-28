import { NextResponse } from "next/server";
import { isTelegramAdmin } from "@/lib/auth/require-admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) {
      return NextResponse.json({ error: "Not signed in." }, { status: 401, headers: { "Cache-Control": "no-store" } });
    }

    const { data: profile, error: profileError } = await supabase
      .from("users")
      .select("id, telegram_id, display_name, username, is_suspended")
      .eq("id", authData.user.id)
      .maybeSingle();
    if (profileError || !profile) {
      return NextResponse.json({ error: "Profile is unavailable." }, { status: 404, headers: { "Cache-Control": "no-store" } });
    }
    if (profile.is_suspended) {
      await supabase.auth.signOut({ scope: "local" });
      return NextResponse.json({ error: "This account is suspended." }, { status: 403, headers: { "Cache-Control": "no-store" } });
    }

    return NextResponse.json(
      { user: { id: profile.id, displayName: profile.display_name ?? "Student", username: profile.username, isAdmin: isTelegramAdmin(profile.telegram_id) } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Session could not be checked." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

export async function DELETE() {
  try {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut({ scope: "local" });
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Sign-out could not be completed." }, { status: 503 });
  }
}
