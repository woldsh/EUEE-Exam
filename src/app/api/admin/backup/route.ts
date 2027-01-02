import { NextResponse } from "next/server";
import {
  buildBackupPayload,
  sendBackupToTelegramChat,
  VALID_BACKUP_SCOPES,
  type BackupScope,
} from "@/lib/admin/backup";
import { requireAdmin } from "@/lib/auth/require-admin";

export async function GET(request: Request) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  const url = new URL(request.url);
  const rawScope = (url.searchParams.get("scope") ?? "all").trim() as BackupScope;
  const scope: BackupScope = VALID_BACKUP_SCOPES.has(rawScope) ? rawScope : "all";

  try {
    const result = await buildBackupPayload(check.context.admin, scope);
    const json = JSON.stringify(result.payload, null, 2);

    return new NextResponse(json, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${result.filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not generate backup." },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) {
    return NextResponse.json({ error: "Telegram bot token is not configured." }, { status: 503 });
  }

  let scope: BackupScope = "all";
  try {
    const body = (await request.json().catch(() => null)) as { scope?: string } | null;
    if (body?.scope && VALID_BACKUP_SCOPES.has(body.scope as BackupScope)) {
      scope = body.scope as BackupScope;
    }
  } catch {
    // default to "all"
  }

  try {
    const result = await buildBackupPayload(check.context.admin, scope);
    const json = JSON.stringify(result.payload, null, 2);
    const sizeKb = Math.max(1, Math.round(Buffer.byteLength(json, "utf8") / 1024));
    const caption = [
      `EUEE Exam Backup (${scope})`,
      `Courses: ${result.counts.subjects} · Exams: ${result.counts.exams} · Questions: ${result.counts.questions}`,
      `Students: ${result.counts.users} · Payments: ${result.counts.subscriptions}`,
      `Size: ${sizeKb} KB`,
    ].join("\n");

    await sendBackupToTelegramChat(botToken, check.context.telegramId, result.filename, json, caption);

    return NextResponse.json(
      {
        sent: true,
        filename: result.filename,
        sizeKb,
        counts: result.counts,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not send backup to Telegram." },
      { status: 503 },
    );
  }
}
