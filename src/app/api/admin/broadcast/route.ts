import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";
import type { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type BroadcastAudience =
  | "all"
  | "paid"
  | "free"
  | "natural-science"
  | "social-science";

const VALID_AUDIENCES = new Set<BroadcastAudience>([
  "all",
  "paid",
  "free",
  "natural-science",
  "social-science",
]);

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_PHOTO_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const CHANNEL_URL = "https://t.me/EUEEExam";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

async function loadAudienceBuckets(admin: AdminClient) {
  const usersRes = await admin
    .from("users")
    .select("id, telegram_id, is_suspended")
    .eq("is_suspended", false);

  if (usersRes.error) {
    throw new Error("Could not load student accounts.");
  }

  const activeUsers = (usersRes.data ?? []).filter((u) => /^\d+$/.test(u.telegram_id));
  const nowIso = new Date().toISOString();

  const subsRes = await admin
    .from("subscription_requests")
    .select("user_id, stream")
    .eq("status", "approved")
    .gt("expires_at", nowIso);

  const paidIds = new Set<string>();
  const naturalIds = new Set<string>();
  const socialIds = new Set<string>();

  if (!subsRes.error) {
    for (const row of subsRes.data ?? []) {
      paidIds.add(row.user_id);
      if (row.stream === "both") {
        naturalIds.add(row.user_id);
        socialIds.add(row.user_id);
      } else if (row.stream === "natural-science") {
        naturalIds.add(row.user_id);
      } else if (row.stream === "social-science") {
        socialIds.add(row.user_id);
      }
    }
  }

  return {
    all: activeUsers,
    paid: activeUsers.filter((u) => paidIds.has(u.id)),
    free: activeUsers.filter((u) => !paidIds.has(u.id)),
    "natural-science": activeUsers.filter((u) => naturalIds.has(u.id)),
    "social-science": activeUsers.filter((u) => socialIds.has(u.id)),
  };
}

export async function GET() {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  try {
    const buckets = await loadAudienceBuckets(check.context.admin);
    return NextResponse.json(
      {
        counts: {
          all: buckets.all.length,
          paid: buckets.paid.length,
          free: buckets.free.length,
          "natural-science": buckets["natural-science"].length,
          "social-science": buckets["social-science"].length,
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not load audience counts." },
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

  let audienceRaw = "all";
  let messageText = "";
  let buttonType = "open_app"; // "none" | "open_app" | "join_channel" | "both"
  let testOnly = false;
  let photoFile: File | null = null;

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json({ error: "Could not read form data." }, { status: 400 });
    }
    audienceRaw = String(formData.get("audience") ?? "all").trim();
    messageText = String(formData.get("message") ?? "").trim();
    buttonType = String(formData.get("buttonType") ?? "open_app").trim();
    testOnly = String(formData.get("testOnly") ?? "false") === "true";

    const maybePhoto = formData.get("photo");
    if (maybePhoto instanceof File && maybePhoto.size > 0) {
      if (maybePhoto.size > MAX_PHOTO_BYTES) {
        return NextResponse.json({ error: "Photo must be 5 MB or smaller." }, { status: 413 });
      }
      if (maybePhoto.type && !ALLOWED_PHOTO_TYPES.has(maybePhoto.type.toLowerCase())) {
        return NextResponse.json({ error: "Photo must be JPG, PNG, or WebP." }, { status: 400 });
      }
      photoFile = maybePhoto;
    }
  } else {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Invalid broadcast payload." }, { status: 400 });
    }
    const rec = body as Record<string, unknown>;
    audienceRaw = typeof rec.audience === "string" ? rec.audience.trim() : "all";
    messageText = typeof rec.message === "string" ? rec.message.trim() : "";
    buttonType = typeof rec.buttonType === "string" ? rec.buttonType.trim() : "open_app";
    testOnly = rec.testOnly === true;
  }

  if (!VALID_AUDIENCES.has(audienceRaw as BroadcastAudience)) {
    return NextResponse.json({ error: "Invalid target audience." }, { status: 400 });
  }
  const audience = audienceRaw as BroadcastAudience;

  const maxLen = photoFile ? 1000 : 2000;
  if (!messageText || messageText.length > maxLen) {
    return NextResponse.json(
      { error: `Message must be between 1 and ${maxLen} characters${photoFile ? " when attaching a photo" : ""}.` },
      { status: 400 },
    );
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  const inlineKeyboard: { text: string; url?: string; web_app?: { url: string } }[][] = [];
  if ((buttonType === "open_app" || buttonType === "both") && appUrl) {
    inlineKeyboard.push([{ text: "🚀 Open EUEE Exam", web_app: { url: `${appUrl}/subjects` } }]);
  }
  if (buttonType === "join_channel" || buttonType === "both") {
    inlineKeyboard.push([{ text: "📢 Join Channel", url: CHANNEL_URL }]);
  }
  const replyMarkup = inlineKeyboard.length > 0 ? { inline_keyboard: inlineKeyboard } : undefined;

  let recipients: { telegram_id: string }[];
  if (testOnly) {
    recipients = [{ telegram_id: check.context.telegramId }];
  } else {
    try {
      const buckets = await loadAudienceBuckets(check.context.admin);
      recipients = buckets[audience];
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Could not load recipients." },
        { status: 503 },
      );
    }
  }

  if (recipients.length === 0) {
    return NextResponse.json({ error: "No students match this audience right now." }, { status: 400 });
  }

  const photoBytes = photoFile ? new Uint8Array(await photoFile.arrayBuffer()) : null;
  const photoType = photoFile?.type || "image/jpeg";
  const photoName = photoFile?.name || "announcement.jpg";

  let sent = 0;
  let failed = 0;
  let sampleError: string | undefined;

  const BATCH_SIZE = 5;
  for (let i = 0; i < recipients.length; i += BATCH_SIZE) {
    const batch = recipients.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (recipient) => {
        try {
          let res: Response;
          if (photoBytes) {
            const fd = new FormData();
            fd.append("chat_id", recipient.telegram_id);
            fd.append("photo", new Blob([photoBytes], { type: photoType }), photoName);
            fd.append("caption", messageText);
            if (replyMarkup) fd.append("reply_markup", JSON.stringify(replyMarkup));
            res = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
              method: "POST",
              body: fd,
              cache: "no-store",
            });
          } else {
            res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                chat_id: recipient.telegram_id,
                text: messageText,
                ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
              }),
              cache: "no-store",
            });
          }
          if (res.ok) {
            sent += 1;
          } else {
            failed += 1;
            if (!sampleError) {
              const errJson = (await res.json().catch(() => null)) as { description?: string } | null;
              sampleError = errJson?.description ?? `HTTP ${res.status}`;
            }
          }
        } catch (err) {
          failed += 1;
          if (!sampleError) {
            sampleError = err instanceof Error ? err.message : "Network error";
          }
        }
      }),
    );

    if (i + BATCH_SIZE < recipients.length) {
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
  }

  return NextResponse.json(
    {
      testOnly,
      audience,
      total: recipients.length,
      sent,
      failed,
      ...(sampleError ? { sampleError } : {}),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
