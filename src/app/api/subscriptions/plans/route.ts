import { NextResponse } from "next/server";
import { loadLiveSubscriptionPlans } from "@/lib/plans-server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  try {
    const admin = createSupabaseAdminClient();
    const plans = await loadLiveSubscriptionPlans(admin);
    return NextResponse.json({ plans }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Plans could not be loaded." }, { status: 503 });
  }
}
