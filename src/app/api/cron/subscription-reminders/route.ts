import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { publishSubscriptionExpiryReminders } from "@/lib/notifications";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "Cron authentication is not configured." }, { status: 503 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  try {
    const result = await publishSubscriptionExpiryReminders(createSupabaseAdminClient());
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Subscription expiry reminder job failed:", error);
    return NextResponse.json({ error: "Subscription expiry reminders could not be sent." }, { status: 503 });
  }
}
