"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { NotificationCenter } from "@/components/profile/notification-center";
import { getStreamLabel } from "@/lib/streams";
import type { PaymentMethod } from "@/lib/subscriptions";
import type { UserAccessStatus } from "@/lib/subscriptions-server";
import { useLanguage } from "@/components/providers/language-provider";

type ProfilePayload = {
  profile: {
    id: string;
    telegramId: string;
    displayName: string;
    username: string | null;
    memberSince: string;
    isAdmin: boolean;
  };
  access: UserAccessStatus;
  stats: {
    completedSessions: number;
    answeredQuestions: number;
    correctAnswers: number;
    accuracy: number;
    bestScore: number | null;
  };
  examHistory: {
    id: string;
    courseName: string;
    attemptType: "practice" | "mock";
    status: "in_progress" | "completed" | "abandoned";
    totalQuestions: number;
    score: number | null;
    startedAt: string;
    completedAt: string | null;
  }[];
  referral: {
    inviteLink: string;
    invitedUsers: number;
    totalEarned: number;
    availableBalance: number;
    minWithdrawal: number;
    commissionPercent: number;
    tableReady: boolean;
  };
  withdrawals: {
    id: string;
    wallet: string;
    amountEtb: number;
    payoutMethod: PaymentMethod;
    accountDetails: string;
    status: "pending" | "paid" | "rejected";
    createdAt: string;
  }[];
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "A";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

const emptySubscribe = () => () => {};
function readTelegramPhotoUrl(): string | null {
  if (typeof window === "undefined") return null;
  const raw = window.Telegram?.WebApp?.initDataUnsafe?.user?.photo_url;
  return typeof raw === "string" && raw.startsWith("https://") ? raw : null;
}

export function ProfileClient() {
  const { t } = useLanguage();
  const [data, setData] = useState<ProfilePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const avatarUrl = useSyncExternalStore(emptySubscribe, readTelegramPhotoUrl, () => null);
  const [avatarFailed, setAvatarFailed] = useState(false);

  // Inline Edit Name state
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [nameNotice, setNameNotice] = useState<string | null>(null);

  // Withdrawal form state
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [payoutMethod, setPayoutMethod] = useState<PaymentMethod>("telebirr");
  const [accountDetails, setAccountDetails] = useState("");
  const [submittingWithdrawal, setSubmittingWithdrawal] = useState(false);
  const [withdrawalNotice, setWithdrawalNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  // Expandable tools
  const [showHistory, setShowHistory] = useState(false);
  const [showAbout, setShowAbout] = useState(false);

  async function reloadProfile() {
    try {
      const res = await fetch("/api/profile", { cache: "no-store" });
      const body = (await res.json()) as ProfilePayload & { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Profile could not be loaded.");
      setData(body);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Profile could not be loaded.");
    }
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/profile", { cache: "no-store" })
      .then(async (res) => {
        const body = (await res.json()) as ProfilePayload & { error?: string };
        if (!res.ok) throw new Error(body.error ?? "Profile could not be loaded.");
        return body;
      })
      .then((body) => {
        if (active) setData(body);
      })
      .catch((caught: unknown) => {
        if (active) setError(caught instanceof Error ? caught.message : "Profile could not be loaded.");
      });
    return () => {
      active = false;
    };
  }, []);

  async function copyValue(value: string, key: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setCopiedKey(null);
    }
  }

  async function handleSaveName(event: React.FormEvent) {
    event.preventDefault();
    const cleaned = nameInput.trim();
    if (cleaned.length < 2) {
      setNameNotice("Enter at least 2 characters.");
      return;
    }
    setSavingName(true);
    setNameNotice(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: cleaned }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Could not update name.");
      setEditingName(false);
      await reloadProfile();
      setNameNotice("Name updated!");
      window.setTimeout(() => setNameNotice(null), 2200);
    } catch (caught) {
      setNameNotice(caught instanceof Error ? caught.message : "Could not update name.");
    } finally {
      setSavingName(false);
    }
  }

  async function handleSubmitWithdrawal(event: React.FormEvent) {
    event.preventDefault();
    if (!data) return;
    setWithdrawalNotice(null);
    const amountNum = Number(withdrawAmount);
    if (!Number.isFinite(amountNum) || amountNum < data.referral.minWithdrawal) {
      setWithdrawalNotice({
        kind: "error",
        text: `Minimum withdrawal is ETB ${data.referral.minWithdrawal.toFixed(2)}.`,
      });
      return;
    }
    if (amountNum > data.referral.availableBalance) {
      setWithdrawalNotice({
        kind: "error",
        text: `Amount exceeds available balance (ETB ${data.referral.availableBalance.toFixed(2)}).`,
      });
      return;
    }
    if (accountDetails.trim().length < 6) {
      setWithdrawalNotice({ kind: "error", text: "Enter your Telebirr phone or CBE account number." });
      return;
    }

    setSubmittingWithdrawal(true);
    try {
      const res = await fetch("/api/profile/withdrawals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: amountNum,
          payoutMethod,
          accountDetails: accountDetails.trim(),
        }),
      });
      const body = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(body.error ?? "Could not submit withdrawal request.");
      setWithdrawAmount("");
      setAccountDetails("");
      setWithdrawalNotice({
        kind: "ok",
        text: body.message ?? "Withdrawal request submitted!",
      });
      await reloadProfile();
    } catch (caught) {
      setWithdrawalNotice({
        kind: "error",
        text: caught instanceof Error ? caught.message : "Could not submit withdrawal request.",
      });
    } finally {
      setSubmittingWithdrawal(false);
    }
  }

  if (!data && !error) return <LoadingState label="Loading your profile…" />;
  if (error || !data) return <ErrorState message={error ?? "Profile could not be loaded."} />;

  const { profile, access, stats, examHistory, referral, withdrawals } = data;
  const canWithdraw = referral.availableBalance >= referral.minWithdrawal;
  const memberDate = new Date(profile.memberSince).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const telegramShareUrl = `https://t.me/share/url?url=${encodeURIComponent(
    referral.inviteLink,
  )}&text=${encodeURIComponent("Prepare for Ethiopian University Entrance Exams on EUEE Exam! 🎓")}`;

  return (
    <div className="prof-shell">
      <header className="exam-topbar">
        <Link href="/subjects" className="exam-back-btn">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
          Back
        </Link>
        <h1 className="exam-topbar-title">{t("Your profile")}</h1>
      </header>

      <NotificationCenter />

      {/* Card 1: Student Account Card */}
      <section className="prof-account-card">
        <div className="prof-account-stripe" aria-hidden="true" />
        <div className="prof-account-top">
          <div className="prof-avatar" aria-hidden="true">
            {avatarUrl && !avatarFailed ? (
              <Image
                src={avatarUrl}
                alt={profile.displayName}
                width={160}
                height={160}
                unoptimized
                className="prof-avatar-img"
                onError={() => setAvatarFailed(true)}
              />
            ) : (
              getInitials(profile.displayName)
            )}
          </div>
          <div className="prof-account-info">
            <span className="prof-role-badge">
              🎓 {profile.isAdmin ? "ADMIN ACCOUNT" : "STUDENT ACCOUNT"}
            </span>
            {editingName ? (
              <form className="prof-name-form" onSubmit={(e) => void handleSaveName(e)}>
                <input
                  type="text"
                  minLength={2}
                  maxLength={60}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="Your display name"
                  autoFocus
                />
                <button type="submit" className="prof-mini-btn is-primary" disabled={savingName}>
                  {savingName ? "…" : "Save"}
                </button>
                <button
                  type="button"
                  className="prof-mini-btn"
                  disabled={savingName}
                  onClick={() => setEditingName(false)}
                >
                  Cancel
                </button>
              </form>
            ) : (
              <div className="prof-name-row">
                <h2>{profile.displayName}</h2>
                <button
                  type="button"
                  className="prof-edit-name-btn"
                  onClick={() => {
                    setNameInput(profile.displayName);
                    setEditingName(true);
                    setNameNotice(null);
                  }}
                >
                  ✎ Edit
                </button>
              </div>
            )}
            {profile.username ? <p className="prof-handle">@{profile.username}</p> : null}
            {nameNotice ? <p className="prof-inline-note">{nameNotice}</p> : null}
          </div>
        </div>
        <div className="prof-member-row">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="18" rx="2" />
            <path d="M16 2v4M8 2v4M3 10h18" />
          </svg>
          <span>{t("Member since")} {memberDate}</span>
        </div>
      </section>

      {/* Card 2: Exam Access Card */}
      <section className="prof-card">
        <div className="prof-access-top">
          <span className="prof-icon-box is-blue" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
          </span>
          <div className="prof-access-copy">
            <small>{t("Exam access")}</small>
            <strong>
              {access.isAdmin
                ? "Admin Full Access"
                : access.unlockedStreams?.length
                  ? access.unlockedStreams.length === 2
                    ? "Natural & Social Science Unlocked"
                    : `${getStreamLabel(access.unlockedStreams[0])} Unlocked`
                  : "Choose a preparation plan"}
            </strong>
          </div>
          <span className={`prof-plan-pill${access.isAdmin || access.unlockedStreams?.length ? " is-active" : access.pendingRequest ? " is-pending" : ""}`}>
            {access.isAdmin
              ? "Active"
              : access.activePlan
                ? `${access.activePlan.planName} · ${new Date(access.activePlan.expiresAt).toLocaleDateString()}`
                : access.pendingRequest
                  ? `Pending (${getStreamLabel(access.pendingRequest.stream)})`
                  : "No active plan"}
          </span>
        </div>
        <Link href="/subscribe" className="prof-access-link">
          <span>{access.hasFullAccess ? t("Manage or extend plan") : t("Explore plans")}</span>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m9 18 6-6-6-6" />
          </svg>
        </Link>
      </section>

      {/* Card 3: Study Progress Stats (Advanced feature!) */}
      <section className="prof-card">
        <div className="prof-card-head">
          <h3>{t("Study progress")}</h3>
          <Link href="/practice" className="prof-small-link">{t("Practice")} →</Link>
        </div>
        <div className="prof-stats-grid">
          <div className="prof-stat-tile">
            <span>{t("Sessions")}</span>
            <strong>{stats.completedSessions}</strong>
          </div>
          <div className="prof-stat-tile">
            <span>{t("Answered")}</span>
            <strong>{stats.answeredQuestions}</strong>
          </div>
          <div className="prof-stat-tile">
            <span>{t("Accuracy")}</span>
            <strong>{stats.accuracy}%</strong>
          </div>
          <div className="prof-stat-tile">
            <span>{t("Best score")}</span>
            <strong>{stats.bestScore !== null ? `${stats.bestScore}%` : "—"}</strong>
          </div>
        </div>
      </section>

      {/* Card 4: Referral Wallet & Withdrawal (matching screenshots 1–3) */}
      <section className="prof-card prof-wallet-card">
        <div className="prof-wallet-hero">
          <span className="prof-icon-box is-blue" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
              <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
            </svg>
          </span>
          <div>
            <h3>{t("Referral wallet")}</h3>
            <p>Earn {referral.commissionPercent}% when an invited user makes an approved payment.</p>
          </div>
        </div>

        <div className="prof-wallet-stats">
          <div className="prof-wallet-stat">
            <span>👥 Invited users</span>
            <strong>{referral.invitedUsers}</strong>
          </div>
          <div className="prof-wallet-stat">
            <span>$ Total earned</span>
            <strong>{referral.totalEarned.toFixed(2)}</strong>
          </div>
        </div>

        <div className="prof-invite-block">
          <label className="prof-field-label" htmlFor="invite-link-input">{t("Your invite link")}</label>
          <div className="prof-invite-row">
            <input
              id="invite-link-input"
              type="text"
              readOnly
              value={referral.inviteLink}
              onFocus={(e) => e.currentTarget.select()}
            />
            <button
              type="button"
              className="prof-copy-btn"
              onClick={() => void copyValue(referral.inviteLink, "invite")}
            >
              {copiedKey === "invite" ? "Copied ✓" : "Copy"}
            </button>
          </div>
          <a
            href={telegramShareUrl}
            target="_blank"
            rel="noreferrer"
            className="prof-share-link"
          >
            Share invite link on Telegram ↗
          </a>
        </div>

        <div className="prof-balance-block">
          <div className="prof-balance-head">
            <span>💳 Available balance</span>
            <strong>ETB {referral.availableBalance.toFixed(2)}</strong>
          </div>
          <div className="prof-balance-note">
            {referral.availableBalance > 0
              ? `You can withdraw ETB ${referral.availableBalance.toFixed(2)} once it reaches ETB ${referral.minWithdrawal.toFixed(2)}.`
              : "Your referral earnings will appear here after an invited user's payment is approved."}
          </div>
        </div>

        <form className="prof-withdraw-form" onSubmit={(e) => void handleSubmitWithdrawal(e)}>
          <div className="prof-withdraw-head">
            <h4>↓ Request a withdrawal</h4>
            <p>Minimum {referral.minWithdrawal.toFixed(2)} in the selected wallet. Requests are reviewed by an admin.</p>
          </div>

          <div className="prof-withdraw-grid">
            <label className="prof-input-group">
              <span>{t("Wallet")}</span>
              <select defaultValue="referral" disabled>
                <option value="referral">Referral wallet</option>
              </select>
            </label>
            <label className="prof-input-group">
              <span>{t("Amount")}</span>
              <input
                type="number"
                min={referral.minWithdrawal}
                step="0.01"
                placeholder="50 or more"
                value={withdrawAmount}
                onChange={(e) => setWithdrawAmount(e.target.value)}
              />
            </label>
            <label className="prof-input-group">
              <span>{t("Payout method")}</span>
              <select
                value={payoutMethod}
                onChange={(e) => setPayoutMethod(e.target.value as PaymentMethod)}
              >
                <option value="telebirr">Telebirr</option>
                <option value="cbe">CBE</option>
              </select>
            </label>
            <label className="prof-input-group">
              <span>{t("Phone/account details")}</span>
              <input
                type="text"
                placeholder="Phone or account number"
                value={accountDetails}
                onChange={(e) => setAccountDetails(e.target.value)}
              />
            </label>
          </div>

          {withdrawalNotice ? (
            <p className={`sub-notice ${withdrawalNotice.kind === "error" ? "is-error" : "is-ok"}`} role="status">
              {withdrawalNotice.text}
            </p>
          ) : null}

          <button
            type="submit"
            className="prof-withdraw-btn"
            disabled={!canWithdraw || submittingWithdrawal}
          >
            {submittingWithdrawal ? "Submitting…" : "Submit withdrawal request"}
          </button>
        </form>

        <div className="prof-history-divider">
          <h4>{t("Withdrawal history")}</h4>
          {withdrawals.length === 0 ? (
            <p className="prof-muted">{t("No withdrawal requests yet.")}</p>
          ) : (
            <div className="prof-list">
              {withdrawals.map((w) => (
                <div className="prof-list-row" key={w.id}>
                  <div>
                    <strong>ETB {w.amountEtb.toFixed(2)} · {w.payoutMethod.toUpperCase()}</strong>
                    <small>{w.accountDetails} · {new Date(w.createdAt).toLocaleDateString()}</small>
                  </div>
                  <span className={`admin-status ${w.status === "paid" ? "active" : w.status === "rejected" ? "suspended" : "pending"}`}>
                    {w.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Card 5: Your Tools & Support (matching screenshot 3) */}
      <section className="prof-card prof-tools-card">
        <p className="prof-tools-label">{t("YOUR TOOLS & SUPPORT")}</p>

        <button type="button" className="prof-tool-row" onClick={() => setShowHistory((v) => !v)}>
          <span className="prof-icon-box is-blue" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
              <path d="M6 12v5c0 1.66 2.69 3 6 3s6-1.34 6-3v-5" />
            </svg>
          </span>
          <span className="prof-tool-copy">
            <strong>{t("Exam history")}</strong>
            <small>{t("Review your completed practice sessions")}</small>
          </span>
          <span className="prof-tool-chevron" aria-hidden="true">{showHistory ? "⌄" : "›"}</span>
        </button>

        {showHistory ? (
          <div className="prof-drawer">
            {examHistory.length === 0 ? (
              <p className="prof-muted">{t("No completed practice sessions yet. Start an exam to track your score!")}</p>
            ) : (
              <div className="prof-list">
                {examHistory.map((item) => (
                  <div className="prof-list-row" key={item.id}>
                    <div>
                      <strong>{item.courseName}</strong>
                      <small>
                        {item.totalQuestions} questions · {new Date(item.startedAt).toLocaleDateString()}
                      </small>
                    </div>
                    <span className="prof-score-chip">
                      {item.score !== null ? `${item.score}%` : item.status === "completed" ? "Done" : "In progress"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}

        <button
          type="button"
          className="prof-tool-row"
          onClick={() => void copyValue("+251921843172", "phone")}
        >
          <span className="prof-icon-box is-blue" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
            </svg>
          </span>
          <span className="prof-tool-copy">
            <strong>{t("Support phone")}</strong>
            <small>{copiedKey === "phone" ? "Copied +251 921843172 ✓" : "+251 921843172 · Tap to copy"}</small>
          </span>
        </button>

        <a
          href="https://t.me/EUEEExam"
          target="_blank"
          rel="noreferrer"
          className="prof-tool-row"
        >
          <span className="prof-icon-box is-blue" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 11l18-5v12L3 14v-3z" />
              <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
            </svg>
          </span>
          <span className="prof-tool-copy">
            <strong>{t("Join channel")}</strong>
            <small>@EUEEExam · Exam updates, tips &amp; announcements</small>
          </span>
          <span className="prof-tool-chevron" aria-hidden="true">›</span>
        </a>

        <a
          href="https://t.me/EUEE_exam"
          target="_blank"
          rel="noreferrer"
          className="prof-tool-row"
        >
          <span className="prof-icon-box is-blue" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m22 2-7 20-4-9-9-4Z" />
              <path d="M22 2 11 13" />
            </svg>
          </span>
          <span className="prof-tool-copy">
            <strong>{t("Telegram support")}</strong>
            <small>@EUEE_exam · Chat with us or send feedback</small>
          </span>
          <span className="prof-tool-chevron" aria-hidden="true">›</span>
        </a>

        <button type="button" className="prof-tool-row" onClick={() => setShowAbout((v) => !v)}>
          <span className="prof-icon-box is-blue" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 16v-4M12 8h.01" />
            </svg>
          </span>
          <span className="prof-tool-copy">
            <strong>{t("About EUEE Exam")}</strong>
            <small>{t("Learn about the learning platform")}</small>
          </span>
          <span className="prof-tool-chevron" aria-hidden="true">{showAbout ? "⌄" : "›"}</span>
        </button>

        {showAbout ? (
          <div className="prof-drawer">
            <p className="prof-about-copy">
              <strong>EUEE Exam</strong> helps Ethiopian students prepare for Natural Science and Social Science University Entrance Exams with organized past papers, timed exam simulations, step-by-step explanations, and instant Telegram support.
            </p>
          </div>
        ) : null}
      </section>
    </div>
  );
}
