import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { AcademicStream } from "@/lib/supabase/database.types";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

export type NotificationType =
  | "payment_approved"
  | "payment_rejected"
  | "subscription_expiring"
  | "new_course"
  | "new_exam";

export type NotificationContent = {
  type: NotificationType;
  title: string;
  message: string;
  href: string;
  eventKey: string;
};

type NotificationRecipient = {
  id: string;
  telegram_id: string | null;
};

type PersonalizedNotification = {
  recipient: NotificationRecipient;
  content: NotificationContent;
};

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]!);
}

async function insertNotifications(
  admin: AdminClient,
  recipients: NotificationRecipient[],
  content: NotificationContent,
) {
  const created: NotificationRecipient[] = [];
  for (let offset = 0; offset < recipients.length; offset += 500) {
    const batch = recipients.slice(offset, offset + 500);
    const { data, error } = await admin
      .from("notifications")
      .upsert(
        batch.map((recipient) => ({
          user_id: recipient.id,
          type: content.type,
          title: content.title,
          message: content.message,
          href: content.href,
          dedupe_key: `${content.eventKey}:${recipient.id}`,
        })),
        { onConflict: "dedupe_key", ignoreDuplicates: true },
      )
      .select("user_id");
    if (error) throw new Error("Could not save personalized notifications.");

    const insertedUsers = new Set((data ?? []).map((row) => row.user_id));
    created.push(...batch.filter((recipient) => insertedUsers.has(recipient.id)));
  }
  return created;
}

export async function createUserNotification(
  admin: AdminClient,
  userId: string,
  content: NotificationContent,
) {
  await insertNotifications(admin, [{ id: userId, telegram_id: null }], content);
}

async function sendTelegramNotifications(
  recipients: NotificationRecipient[],
  content: NotificationContent,
) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) return { sent: 0, failed: recipients.length };

  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  let sent = 0;
  let failed = 0;

  for (let offset = 0; offset < recipients.length; offset += 5) {
    const batch = recipients.slice(offset, offset + 5);
    await Promise.all(batch.map(async (recipient) => {
      if (!recipient.telegram_id || !/^\d+$/.test(recipient.telegram_id)) {
        failed += 1;
        return;
      }
      try {
        const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: recipient.telegram_id,
            text: `<b>${escapeHtml(content.title)}</b>\n${escapeHtml(content.message)}`,
            parse_mode: "HTML",
            ...(appUrl ? {
              reply_markup: {
                inline_keyboard: [[{
                  text: "Open EUEE Exam",
                  web_app: { url: `${appUrl}${content.href}` },
                }]],
              },
            } : {}),
          }),
          cache: "no-store",
        });
        if (response.ok) sent += 1;
        else {
          failed += 1;
          console.error("Telegram notification failed:", response.status, await response.text());
        }
      } catch (error) {
        failed += 1;
        console.error("Telegram notification request failed:", error);
      }
    }));
    if (offset + 5 < recipients.length) {
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
  }
  return { sent, failed };
}

export async function publishNotification(
  admin: AdminClient,
  recipients: NotificationRecipient[],
  content: NotificationContent,
) {
  const entries = recipients.map((recipient) => ({ recipient, content }));
  const published = await publishPersonalizedNotifications(admin, entries);
  return { notified: published.notified, sent: published.sent, failed: published.failed };
}

async function publishPersonalizedNotifications(
  admin: AdminClient,
  entries: PersonalizedNotification[],
) {
  const createdKeys = new Set<string>();
  for (let offset = 0; offset < entries.length; offset += 500) {
    const batch = entries.slice(offset, offset + 500);
    const { data, error } = await admin
      .from("notifications")
      .upsert(
        batch.map(({ recipient, content }) => ({
          user_id: recipient.id,
          type: content.type,
          title: content.title,
          message: content.message,
          href: content.href,
          dedupe_key: `${content.eventKey}:${recipient.id}`,
        })),
        { onConflict: "dedupe_key", ignoreDuplicates: true },
      )
      .select("dedupe_key");
    if (error) throw new Error("Could not save personalized notifications.");
    for (const row of data ?? []) createdKeys.add(row.dedupe_key);
  }

  const createdEntries = entries.filter(({ recipient, content }) =>
    createdKeys.has(`${content.eventKey}:${recipient.id}`),
  );
  let sent = 0;
  let failed = 0;
  for (let offset = 0; offset < createdEntries.length; offset += 5) {
    const batch = createdEntries.slice(offset, offset + 5);
    const results = await Promise.all(batch.map(({ recipient, content }) =>
      sendTelegramNotifications([recipient], content),
    ));
    for (const result of results) {
      sent += result.sent;
      failed += result.failed;
    }
    if (offset + 5 < createdEntries.length) {
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
  }
  return { notified: createdEntries.length, sent, failed };
}

async function loadActiveStreamRecipients(admin: AdminClient, stream: AcademicStream) {
  const activeRows: { user_id: string }[] = [];
  const matchingStreams = stream === "both"
    ? ["natural-science", "social-science", "both"] as const
    : [stream, "both"] as const;

  for (let offset = 0; ; offset += 1_000) {
    const { data, error } = await admin
      .from("subscription_requests")
      .select("user_id")
      .eq("status", "approved")
      .gt("expires_at", new Date().toISOString())
      .in("stream", [...matchingStreams])
      .order("id")
      .range(offset, offset + 999);
    if (error) throw new Error("Could not load students for the announcement.");
    activeRows.push(...(data ?? []));
    if (!data || data.length < 1_000) break;
  }

  const userIds = [...new Set(activeRows.map((row) => row.user_id))];
  const recipients: NotificationRecipient[] = [];
  for (let offset = 0; offset < userIds.length; offset += 500) {
    const { data, error } = await admin
      .from("users")
      .select("id, telegram_id")
      .eq("is_suspended", false)
      .in("id", userIds.slice(offset, offset + 500));
    if (error) throw new Error("Could not load announcement recipients.");
    recipients.push(...(data ?? []));
  }
  return recipients;
}

export async function publishStreamAnnouncement(
  admin: AdminClient,
  stream: AcademicStream,
  content: NotificationContent,
) {
  const recipients = await loadActiveStreamRecipients(admin, stream);
  return publishNotification(admin, recipients, content);
}

export async function publishSubscriptionExpiryReminders(admin: AdminClient, now = new Date()) {
  const startsAt = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
  const endsAt = new Date(now.getTime() + 4 * 24 * 60 * 60 * 1000);
  const dueRows: {
    id: string;
    user_id: string;
    plan_name: string;
    stream: AcademicStream;
    expires_at: string | null;
  }[] = [];

  for (let offset = 0; ; offset += 1_000) {
    const { data, error } = await admin
      .from("subscription_requests")
      .select("id, user_id, plan_name, stream, expires_at")
      .eq("status", "approved")
      .gte("expires_at", startsAt.toISOString())
      .lt("expires_at", endsAt.toISOString())
      .order("id")
      .range(offset, offset + 999);
    if (error) throw new Error("Could not load upcoming subscription expirations.");
    dueRows.push(...(data ?? []));
    if (!data || data.length < 1_000) break;
  }

  const userIds = [...new Set(dueRows.map((row) => row.user_id))];
  const recipients = new Map<string, NotificationRecipient>();
  for (let offset = 0; offset < userIds.length; offset += 500) {
    const { data, error } = await admin
      .from("users")
      .select("id, telegram_id")
      .eq("is_suspended", false)
      .in("id", userIds.slice(offset, offset + 500));
    if (error) throw new Error("Could not load students for subscription reminders.");
    for (const user of data ?? []) recipients.set(user.id, user);
  }

  const entries = dueRows.flatMap((row) => {
    const recipient = recipients.get(row.user_id);
    if (!recipient || !row.expires_at) return [];
    const expiryDate = new Intl.DateTimeFormat("en", {
      dateStyle: "medium",
      timeZone: "Africa/Addis_Ababa",
    }).format(new Date(row.expires_at));
    const streamName = row.stream === "both" ? "both streams" : row.stream === "natural-science" ? "Natural Science" : "Social Science";
    return [{
      recipient,
      content: {
        type: "subscription_expiring" as const,
        title: "Subscription expires in 3 days",
        message: `Your ${row.plan_name} access for ${streamName} expires on ${expiryDate}. Renew to keep full access.`,
        href: "/subscribe",
        eventKey: `subscription-expiry:${row.id}:3-days`,
      },
    }];
  });

  return publishPersonalizedNotifications(admin, entries);
}
