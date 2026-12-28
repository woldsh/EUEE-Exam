import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type UserContext = {
  userId: string;
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
  admin: ReturnType<typeof createSupabaseAdminClient>;
};

export type UserCheck = { ok: true; context: UserContext } | { ok: false; response: NextResponse };

export async function requireUser(): Promise<UserCheck> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) {
      return { ok: false, response: NextResponse.json({ error: "Sign in through Telegram first." }, { status: 401 }) };
    }

    const admin = createSupabaseAdminClient();
    const { data: profile, error } = await admin
      .from("users")
      .select("id, is_suspended")
      .eq("id", authData.user.id)
      .maybeSingle();
    if (error || !profile) {
      return { ok: false, response: NextResponse.json({ error: "Your student profile could not be checked." }, { status: 503 }) };
    }
    if (profile.is_suspended) {
      return { ok: false, response: NextResponse.json({ error: "This account is suspended." }, { status: 403 }) };
    }

    return { ok: true, context: { userId: authData.user.id, supabase, admin } };
  } catch {
    return { ok: false, response: NextResponse.json({ error: "Your sign-in could not be checked." }, { status: 503 }) };
  }
}
