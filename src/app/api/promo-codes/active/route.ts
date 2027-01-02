import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  try {
    const admin = createSupabaseAdminClient();
    const nowIso = new Date().toISOString();
    const { data, error } = await admin
      .from("promo_codes")
      .select("code, kind, discount_value, trial_days, stream, max_uses, used_count, expires_at, note")
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(10);

    if (error) {
      return NextResponse.json({ promos: [] }, { headers: { "Cache-Control": "no-store" } });
    }

    const active = (data ?? [])
      .filter((p) => {
        if (p.expires_at && p.expires_at < nowIso) return false;
        if (p.max_uses !== null && p.used_count >= p.max_uses) return false;
        return true;
      })
      .map((p) => ({
        code: p.code,
        kind: p.kind,
        discountValue: p.discount_value,
        trialDays: p.trial_days,
        stream: p.stream,
        note: p.note,
        remainingUses: p.max_uses !== null ? Math.max(0, p.max_uses - p.used_count) : null,
        expiresAt: p.expires_at,
      }));

    return NextResponse.json({ promos: active }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ promos: [] }, { headers: { "Cache-Control": "no-store" } });
  }
}
