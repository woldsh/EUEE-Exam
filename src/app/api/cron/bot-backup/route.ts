import { NextResponse } from "next/server";
import { buildBackupPayload, sendBackupToTelegramChat } from "@/lib/admin/backup";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "Cron authentication is not configured." }, { status: 503 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const adminIds = (process.env.TELEGRAM_ADMIN_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => /^\d+$/.test(id));

  if (!botToken || adminIds.length === 0) {
    return NextResponse.json(
      { error: "TELEGRAM_BOT_TOKEN and TELEGRAM_ADMIN_IDS are required for bot backups." },
      { status: 503 },
    );
  }

  try {
    const admin = createSupabaseAdminClient();
    const result = await buildBackupPayload(admin, "all");
    const json = JSON.stringify(result.payload, null, 2);
    const sizeKb = Math.max(1, Math.round(Buffer.byteLength(json, "utf8") / 1024));
    const caption = [
      "Automated Weekly EUEE Exam Backup",
      `Courses: ${result.counts.subjects} · Exams: ${result.counts.exams} · Questions: ${result.counts.questions}`,
      `Students: ${result.counts.users} · Payments: ${result.counts.subscriptions}`,
      `Size: ${sizeKb} KB`,
    ].join("\n");

    let sent = 0;
    let failed = 0;
    for (const chatId of adminIds) {
      try {
        await sendBackupToTelegramChat(botToken, chatId, result.filename, json, caption);
        sent += 1;
      } catch {
        failed += 1;
      }
    }

    return NextResponse.json(
      { filename: result.filename, sizeKb, counts: result.counts, sent, failed },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("Automated bot backup failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Automated backup failed." },
      { status: 503 },
    );
  }
}
