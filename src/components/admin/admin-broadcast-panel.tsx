"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

type AudienceKey = "all" | "paid" | "free" | "natural-science" | "social-science";
type ButtonType = "open_app" | "join_channel" | "both" | "none";

type AudienceCounts = Record<AudienceKey, number>;

const AUDIENCE_OPTIONS: { key: AudienceKey; label: string; desc: string; icon: string }[] = [
  { key: "all", label: "All Students", desc: "Every active account", icon: "👥" },
  { key: "free", label: "Free Users", desc: "No active subscription", icon: "🆓" },
  { key: "paid", label: "Paid Subscribers", desc: "Any active plan", icon: "⭐" },
  { key: "natural-science", label: "Natural Science", desc: "Active Natural / Both", icon: "🔬" },
  { key: "social-science", label: "Social Science", desc: "Active Social / Both", icon: "🌍" },
];

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

export function AdminBroadcastPanel() {
  const [counts, setCounts] = useState<AudienceCounts | null>(null);
  const [audience, setAudience] = useState<AudienceKey>("all");
  const [message, setMessage] = useState("");
  const [buttonType, setButtonType] = useState<ButtonType>("open_app");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function refreshCounts() {
    try {
      const res = await fetch("/api/admin/broadcast", { cache: "no-store" });
      if (!res.ok) return;
      const body = (await res.json()) as { counts?: AudienceCounts };
      if (body.counts) setCounts(body.counts);
    } catch {
      // ignore transient error
    }
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/admin/broadcast", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ counts?: AudienceCounts }>) : null))
      .then((body) => {
        if (active && body?.counts) setCounts(body.counts);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    };
  }, [photoPreviewUrl]);

  function handleSelectPhoto(file: File | undefined) {
    setNotice(null);
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setNotice({ kind: "error", text: "Choose a JPG, PNG, or WebP image." });
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setNotice({ kind: "error", text: "Banner photo must be 5 MB or smaller." });
      return;
    }
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoFile(file);
    setPhotoPreviewUrl(URL.createObjectURL(file));
  }

  function clearPhoto() {
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoFile(null);
    setPhotoPreviewUrl(null);
  }

  async function sendBroadcast(testOnly: boolean) {
    const trimmed = message.trim();
    const maxLen = photoFile ? 1000 : 2000;
    if (!trimmed) {
      setNotice({ kind: "error", text: "Write your announcement message first." });
      return;
    }
    if (trimmed.length > maxLen) {
      setNotice({
        kind: "error",
        text: `Message must be ${maxLen} characters or fewer${photoFile ? " when attaching a photo" : ""}.`,
      });
      return;
    }

    if (testOnly) setSendingTest(true);
    else setSending(true);
    setNotice(null);
    setConfirming(false);

    try {
      const formData = new FormData();
      formData.append("audience", audience);
      formData.append("message", trimmed);
      formData.append("buttonType", buttonType);
      formData.append("testOnly", testOnly ? "true" : "false");
      if (photoFile) formData.append("photo", photoFile);

      const res = await fetch("/api/admin/broadcast", {
        method: "POST",
        body: formData,
      });
      const body = (await res.json()) as {
        sent?: number;
        failed?: number;
        total?: number;
        sampleError?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(body.error ?? "Broadcast failed.");

      if (testOnly) {
        setNotice({
          kind: (body.sent ?? 0) > 0 ? "ok" : "error",
          text:
            (body.sent ?? 0) > 0
              ? "Test message sent to your Telegram bot chat!"
              : `Could not send test message${body.sampleError ? `: ${body.sampleError}` : "."}`,
        });
      } else {
        setNotice({
          kind: (body.sent ?? 0) > 0 ? "ok" : "error",
          text: `Delivered to ${body.sent ?? 0} of ${body.total ?? 0} students${
            (body.failed ?? 0) > 0 ? ` (${body.failed} failed${body.sampleError ? `: ${body.sampleError}` : ""})` : "!"
          }`,
        });
        if ((body.sent ?? 0) > 0 && (body.failed ?? 0) === 0) {
          setMessage("");
          clearPhoto();
        }
      }
    } catch (caught) {
      setNotice({
        kind: "error",
        text: caught instanceof Error ? caught.message : "Broadcast could not be sent.",
      });
    } finally {
      setSending(false);
      setSendingTest(false);
    }
  }

  const maxLen = photoFile ? 1000 : 2000;
  const targetCount = counts ? counts[audience] : null;
  const activeOption = AUDIENCE_OPTIONS.find((o) => o.key === audience)!;

  return (
    <section className="admin-panel" aria-labelledby="broadcast-title">
      <div className="admin-panel-heading">
        <div>
          <p className="eyebrow">ANNOUNCEMENTS</p>
          <h2 id="broadcast-title">Broadcast message</h2>
        </div>
        <button type="button" className="admin-action" onClick={() => void refreshCounts()}>
          ↻ Refresh
        </button>
      </div>
      <p className="admin-panel-copy">
        Send one announcement directly to students on Telegram (optional banner photo — never stored in the database).
      </p>

      {/* Audience Selector */}
      <div className="bcast-audience-grid" role="radiogroup" aria-label="Choose target audience">
        {AUDIENCE_OPTIONS.map((opt) => {
          const active = audience === opt.key;
          const count = counts ? counts[opt.key] : "—";
          return (
            <button
              type="button"
              role="radio"
              aria-checked={active}
              key={opt.key}
              className={`bcast-audience-card${active ? " active" : ""}`}
              onClick={() => {
                setAudience(opt.key);
                setConfirming(false);
              }}
            >
              <span className="bcast-audience-top">
                <span aria-hidden="true">{opt.icon}</span>
                <strong>{count}</strong>
              </span>
              <span className="bcast-audience-label">{opt.label}</span>
              <small>{opt.desc}</small>
            </button>
          );
        })}
      </div>

      {/* Composer */}
      <label className="admin-field bcast-composer">
        <span>
          Message ({message.length}/{maxLen})
        </span>
        <textarea
          className="admin-json-textarea bcast-textarea"
          rows={5}
          maxLength={maxLen}
          placeholder="Example: 📢 New 2026 Economics & Biology EUEE exams are now live! Open the app to start practicing."
          value={message}
          onChange={(e) => {
            setMessage(e.target.value);
            setConfirming(false);
          }}
        />
      </label>

      {/* Optional Photo Attachment */}
      <div className="bcast-photo-wrap">
        {photoPreviewUrl && photoFile ? (
          <div className="sub-receipt-preview">
            <Image
              src={photoPreviewUrl}
              alt="Broadcast banner preview"
              width={600}
              height={400}
              unoptimized
              className="sub-receipt-img"
            />
            <div className="sub-receipt-meta">
              <span>{photoFile.name}</span>
              <button type="button" className="sub-receipt-remove" onClick={clearPhoto}>
                Remove
              </button>
            </div>
          </div>
        ) : (
          <label className="sub-receipt-picker">
            <span className="sub-receipt-icon" aria-hidden="true">🖼</span>
            <span className="sub-receipt-picker-copy">
              <strong>Attach photo / banner (optional)</strong>
              <small>JPG, PNG or WebP · Max 5 MB · Not saved in database</small>
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                handleSelectPhoto(e.target.files?.[0]);
                e.currentTarget.value = "";
              }}
            />
          </label>
        )}
      </div>

      {/* Optional Inline Button */}
      <label className="admin-field bcast-btn-select">
        <span>Button attached to message</span>
        <select value={buttonType} onChange={(e) => setButtonType(e.target.value as ButtonType)}>
          <option value="open_app">🚀 Open EUEE Exam (Mini App)</option>
          <option value="join_channel">📢 Join Channel (@EUEEExam)</option>
          <option value="both">Both buttons</option>
          <option value="none">No button</option>
        </select>
      </label>

      {notice ? (
        <p className={`admin-notice${notice.kind === "error" ? " is-error" : ""}`} role="status">
          {notice.text}
        </p>
      ) : null}

      {/* Actions + Confirmation */}
      <div className="bcast-actions">
        <button
          type="button"
          className="admin-action"
          disabled={sending || sendingTest || !message.trim()}
          onClick={() => void sendBroadcast(true)}
        >
          {sendingTest ? "Sending test…" : "Send test to me"}
        </button>

        {!confirming ? (
          <button
            type="button"
            className="practice-primary-button"
            disabled={sending || sendingTest || !message.trim() || targetCount === 0}
            onClick={() => setConfirming(true)}
          >
            📢 Broadcast to {activeOption.label}
            {targetCount !== null ? ` (${targetCount})` : ""}
          </button>
        ) : (
          <div className="bcast-confirm-bar">
            <span>
              Send to <strong>{targetCount ?? "?"}</strong> {activeOption.label.toLowerCase()}?
            </span>
            <button
              type="button"
              className="admin-action admin-action-approve"
              disabled={sending}
              onClick={() => void sendBroadcast(false)}
            >
              {sending ? "Sending…" : "✓ Confirm & Send"}
            </button>
            <button
              type="button"
              className="admin-action"
              disabled={sending}
              onClick={() => setConfirming(false)}
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
