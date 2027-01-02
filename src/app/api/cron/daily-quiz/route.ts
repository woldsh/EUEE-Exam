import { NextResponse } from "next/server";
import { postDailyQuizToChannel } from "@/lib/daily-quiz";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "Cron authentication is not configured." }, { status: 503 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  try {
    const result = await postDailyQuizToChannel(createSupabaseAdminClient());
    return NextResponse.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("Daily quiz cron failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Daily quiz failed." },
      { status: 503 },
    );
  }
}
