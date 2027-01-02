"use client";

import { useState } from "react";

type BackupScope = "all" | "courses" | "exams" | "progress";

const BACKUP_ITEMS: { scope: BackupScope; icon: string; title: string; desc: string }[] = [
  {
    scope: "all",
    icon: "🗄️",
    title: "Full backup",
    desc: "Courses, topics, exams, all questions, students, subscriptions, attempts, referrals & plans in one JSON.",
  },
  {
    scope: "courses",
    icon: "📚",
    title: "Courses & topics",
    desc: "Subjects, stream assignments, cover URLs, topic taxonomy, and subscription plan pricing.",
  },
  {
    scope: "exams",
    icon: "📝",
    title: "Exams & questions",
    desc: "Every exam paper, timer setting, and full question bank with options, answers, explanations & images.",
  },
  {
    scope: "progress",
    icon: "🎓",
    title: "Student progress reports",
    desc: "Per-student summary (scores, paid total, active plan, referrals) plus attempts & payment records.",
  },
];

export function AdminBackupPanel() {
  const [sendingScope, setSendingScope] = useState<BackupScope | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function sendToTelegram(scope: BackupScope) {
    setSendingScope(scope);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope }),
      });
      const body = (await res.json()) as {
        filename?: string;
        sizeKb?: number;
        counts?: { questions: number; users: number; exams: number };
        error?: string;
      };
      if (!res.ok) throw new Error(body.error ?? "Backup could not be sent to Telegram.");
      setNotice({
        kind: "ok",
        text: `Sent "${body.filename}" (${body.sizeKb ?? 0} KB) to your Telegram bot chat!`,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not send backup to Telegram.",
      });
    } finally {
      setSendingScope(null);
    }
  }

  return (
    <section className="admin-panel" aria-labelledby="backup-title">
      <div className="admin-panel-heading">
        <div>
          <p className="eyebrow">BACKUP &amp; EXPORT</p>
          <h2 id="backup-title">Automated bot backup &amp; JSON export</h2>
        </div>
      </div>
      <p className="admin-panel-copy">
        Download clean JSON snapshots anytime, or push a backup file directly to your Telegram bot chat with one tap.
      </p>

      {notice ? (
        <p className={`admin-notice${notice.kind === "error" ? " is-error" : ""}`} role="status">
          {notice.text}
        </p>
      ) : null}

      <div className="backup-grid">
        {BACKUP_ITEMS.map((item) => (
          <article className="admin-item-card backup-card" key={item.scope}>
            <div className="backup-card-head">
              <span className="backup-icon" aria-hidden="true">{item.icon}</span>
              <div>
                <strong>{item.title}</strong>
                <small>{item.desc}</small>
              </div>
            </div>
            <div className="admin-row-actions">
              <a
                className="admin-action admin-action-approve"
                href={`/api/admin/backup?scope=${item.scope}`}
                download
              >
                ↓ Download JSON
              </a>
              <button
                type="button"
                className="admin-action"
                disabled={sendingScope !== null}
                onClick={() => void sendToTelegram(item.scope)}
              >
                {sendingScope === item.scope ? "Sending…" : "✈ Send to bot"}
              </button>
            </div>
          </article>
        ))}
      </div>

      <div className="admin-price-editor backup-cron-card">
        <div className="admin-price-editor-head">
          <strong>🤖 Automated weekly Telegram backup</strong>
          <small className="admin-muted">
            Configured in <code>vercel.json</code> to run every <strong>Sunday at 03:00 UTC</strong> via{" "}
            <code>/api/cron/bot-backup</code>. It automatically sends the full JSON backup document to every ID in{" "}
            <code>TELEGRAM_ADMIN_IDS</code> (requires <code>CRON_SECRET</code> &amp; <code>TELEGRAM_BOT_TOKEN</code>).
          </small>
        </div>
      </div>
    </section>
  );
}
