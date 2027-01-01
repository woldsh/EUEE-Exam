"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useLanguage } from "@/components/providers/language-provider";

type Notification = {
  id: string;
  type: "payment_approved" | "payment_rejected" | "subscription_expiring" | "new_course" | "new_exam";
  title: string;
  message: string;
  href: string;
  read_at: string | null;
  created_at: string;
};

export function NotificationCenter() {
  const { t } = useLanguage();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadNotifications = useCallback(async () => {
    try {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      const body = await response.json() as { notifications?: Notification[]; error?: string };
      if (!response.ok) throw new Error(body.error ?? "Notifications could not be loaded.");
      setNotifications(body.notifications ?? []);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Notifications could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadNotifications);
  }, [loadNotifications]);

  async function markRead(id?: string) {
    try {
      const response = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(id ? { id } : { all: true }),
      });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Notification could not be updated.");
      const readAt = new Date().toISOString();
      setNotifications((current) => current.map((item) =>
        (!id || item.id === id) && !item.read_at ? { ...item, read_at: readAt } : item,
      ));
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Notification could not be updated.");
    }
  }

  const unreadCount = notifications.filter((item) => !item.read_at).length;

  return (
    <section className="prof-card notification-card" aria-labelledby="notifications-title">
      <div className="prof-card-head">
        <h3 id="notifications-title">{t("Notifications")}{unreadCount ? ` (${unreadCount} ${t("new")})` : ""}</h3>
        {unreadCount > 0 ? (
          <button type="button" className="prof-small-link notification-read-all" onClick={() => void markRead()}>
            {t("Mark all read")}
          </button>
        ) : null}
      </div>
      {error ? <p className="notification-error" role="alert">{error}</p> : null}
      {loading ? (
        <p className="prof-muted">{t("Loading notifications…")}</p>
      ) : notifications.length === 0 ? (
        <p className="prof-muted">{t("Payment updates, expiry reminders, and course announcements will appear here.")}</p>
      ) : (
        <div className="notification-list">
          {notifications.map((item) => (
            <article className={`notification-item${item.read_at ? "" : " is-unread"}`} key={item.id}>
              <span className="notification-dot" aria-hidden="true" />
              <div className="notification-item-copy">
                <strong>{item.title}</strong>
                <p>{item.message}</p>
                <small>{new Date(item.created_at).toLocaleString()}</small>
              </div>
              <div className="notification-item-actions">
                <Link href={item.href} onClick={() => { if (!item.read_at) void markRead(item.id); }}>{t("Open")}</Link>
                {!item.read_at ? (
                  <button type="button" onClick={() => void markRead(item.id)} aria-label={`${t("Mark")} ${item.title} ${t("as read")}`}>{t("Mark read")}</button>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
