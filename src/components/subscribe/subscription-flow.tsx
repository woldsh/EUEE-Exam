"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LoadingState } from "@/components/ui/states";
import {
  getPlanById,
  PAYMENT_ACCOUNTS,
  SUBSCRIPTION_PLANS,
  type PaymentMethod,
  type SubscriptionPlan,
  type SubscriptionStatus,
} from "@/lib/subscriptions";

type AccessStatus = {
  hasFullAccess: boolean;
  isAdmin: boolean;
  planId: string | null;
  expiresAt: string | null;
  pendingCount: number;
};

type SubRequest = {
  id: string;
  plan_id: string;
  amount_etb: number;
  duration_days: number;
  payment_method: PaymentMethod;
  transaction_reference: string;
  status: SubscriptionStatus;
  admin_note: string | null;
  expires_at: string | null;
  created_at: string;
};

export function SubscriptionFlow({
  courseName,
  courseSlug,
  streamParam,
}: {
  courseName: string | null;
  courseSlug: string | null;
  streamParam: string | null;
}) {
  const [loading, setLoading] = useState(true);
  const [access, setAccess] = useState<AccessStatus | null>(null);
  const [requests, setRequests] = useState<SubRequest[]>([]);
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("telebirr");
  const [txRef, setTxRef] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function loadStatus() {
    try {
      const response = await fetch("/api/subscriptions/status", { cache: "no-store" });
      if (!response.ok) return;
      const body = (await response.json()) as { access: AccessStatus; requests: SubRequest[] };
      setAccess(body.access);
      setRequests(body.requests ?? []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadStatus();
  }, []);

  async function handleCopy(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Fallback ignored if clipboard blocked.
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedPlan) return;
    setNotice(null);

    const cleaned = txRef.trim();
    if (cleaned.length < 4) {
      setNotice({ kind: "err", text: "Enter the transaction reference from your payment receipt." });
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/subscriptions/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planId: selectedPlan.id,
          paymentMethod,
          transactionReference: cleaned,
          subjectSlug: courseSlug,
        }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Could not submit your payment reference.");

      setTxRef("");
      setSelectedPlan(null);
      setNotice({
        kind: "ok",
        text: "Payment submitted! Keep your transaction reference. Your full access will activate as soon as the admin approves it.",
      });
      await loadStatus();
    } catch (caught) {
      setNotice({
        kind: "err",
        text: caught instanceof Error ? caught.message : "Could not submit your payment reference.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  const backHref = courseSlug
    ? `/subjects/${courseSlug}${streamParam ? `?stream=${encodeURIComponent(streamParam)}` : ""}`
    : "/subjects";
  const scopeLabel = courseName ? `${courseName} & All Courses` : "All Courses";

  if (loading) {
    return (
      <div className="exam-screen-shell">
        <LoadingState label="Loading subscription plans…" />
      </div>
    );
  }

  const activeAccount = PAYMENT_ACCOUNTS[paymentMethod];

  return (
    <div className="exam-screen-shell">
      <header className="exam-topbar">
        {selectedPlan ? (
          <button type="button" className="exam-back-btn" onClick={() => setSelectedPlan(null)}>
            ← Back
          </button>
        ) : (
          <Link href={backHref} className="exam-back-btn">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M19 12H5M12 19l-7-7 7-7" />
            </svg>
            Back
          </Link>
        )}
        <h1 className="exam-topbar-title">
          {selectedPlan ? "Payment instructions" : "Subscription plans"}
        </h1>
      </header>

      {access?.hasFullAccess ? (
        <div className="sub-active-banner" role="status">
          <span className="sub-active-icon" aria-hidden="true">✓</span>
          <div className="sub-banner-copy">
            <strong>{access.isAdmin ? "Admin Access Enabled" : "Full Access Active"}</strong>
            <small>
              {access.expiresAt
                ? `Active until ${new Date(access.expiresAt).toLocaleDateString()}. Renew anytime to extend access.`
                : "You already have full access to all exams and questions."}
            </small>
          </div>
        </div>
      ) : null}

      {notice ? (
        <p className={`sub-notice ${notice.kind === "err" ? "is-error" : "is-ok"}`} role="status">
          {notice.text}
        </p>
      ) : null}

      {!selectedPlan ? (
        <>
          <div className="sub-hero-card">
            <span className="sub-hero-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                <path d="m9 12 2 2 4-4" />
              </svg>
            </span>
            <div className="sub-hero-copy">
              <strong>Unlock {courseName ?? "Full Access"}</strong>
              <small>Choose a plan below for full access to all exams, questions, answers, and explanations.</small>
            </div>
          </div>

          <div className="sub-plans-header">
            <div>
              <h2>Available plans</h2>
              <p>Choose a duration, then follow the payment steps.</p>
            </div>
            <span className="ref-header-pill">{SUBSCRIPTION_PLANS.length} plans</span>
          </div>

          <div className="sub-plans-list">
            {SUBSCRIPTION_PLANS.map((plan) => (
              <article className="sub-plan-card" key={plan.id}>
                <div className="sub-plan-top">
                  <h3>{plan.name}</h3>
                  {plan.badge ? <span className="sub-plan-badge">{plan.badge}</span> : null}
                </div>
                <div className="sub-plan-pills">
                  <span className="sub-pill-gray">◷ {plan.durationLabel}</span>
                  <span className="sub-pill-blue">{scopeLabel}</span>
                </div>
                <div className="sub-plan-price">
                  <strong>ETB {plan.priceEtb}</strong>
                  <span>one-time payment</span>
                </div>
                <button
                  type="button"
                  className="sub-choose-btn"
                  onClick={() => {
                    setNotice(null);
                    setSelectedPlan(plan);
                  }}
                >
                  Choose this plan →
                </button>
              </article>
            ))}
          </div>

          <p className="sub-footer-note">
            Payments are verified before access is activated. Keep your transaction reference until your subscription is approved.
          </p>
        </>
      ) : (
        <form className="sub-payment-card" onSubmit={(event) => void handleSubmit(event)}>
          <p className="sub-payment-intro">
            Send the exact amount below, then enter your transaction reference.
          </p>

          <div className="sub-method-section">
            <span className="sub-field-label">Payment method</span>
            <div className="sub-method-grid" role="radiogroup" aria-label="Payment method">
              {(["telebirr", "cbe"] as const).map((method) => {
                const info = PAYMENT_ACCOUNTS[method];
                const active = paymentMethod === method;
                return (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={active}
                    key={method}
                    className={`sub-method-card${active ? " active" : ""}`}
                    onClick={() => setPaymentMethod(method)}
                  >
                    <strong>{info.label}</strong>
                    <small>{info.subtitle}</small>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="sub-account-details">
            <div className="sub-detail-row">
              <span>Payment amount</span>
              <strong className="sub-amount-highlight">ETB {selectedPlan.priceEtb}</strong>
            </div>

            <div className="sub-detail-row">
              <span>Plan</span>
              <strong>{selectedPlan.name} ({selectedPlan.durationLabel})</strong>
            </div>

            <div className="sub-detail-row">
              <div>
                <span className="sub-detail-caption">{activeAccount.numberLabel}</span>
                <strong className="sub-account-number">{activeAccount.accountNumber}</strong>
              </div>
              <button
                type="button"
                className="sub-copy-btn"
                onClick={() => void handleCopy(activeAccount.id, activeAccount.copyValue)}
              >
                {copiedKey === activeAccount.id ? "Copied ✓" : "Copy"}
              </button>
            </div>

            <div className="sub-detail-row">
              <span>Account name</span>
              <strong>{activeAccount.accountName}</strong>
            </div>
          </div>

          <label className="sub-tx-field">
            <span>Transaction reference *</span>
            <input
              type="text"
              required
              placeholder="Enter the reference from your receipt"
              value={txRef}
              onChange={(event) => setTxRef(event.target.value)}
            />
            <small>We use this reference to verify your payment.</small>
          </label>

          <button type="submit" className="exam-start-btn" disabled={submitting}>
            {submitting ? "Submitting…" : "Submit Payment for Approval →"}
          </button>
        </form>
      )}

      {/* Student's submission history */}
      {requests.length > 0 ? (
        <section className="sub-history-card" aria-label="Your payment requests">
          <h3>Your payment requests</h3>
          <div className="sub-history-list">
            {requests.map((req) => {
              const planName = getPlanById(req.plan_id)?.name ?? req.plan_id;
              const isExpired =
                req.status === "approved" && req.expires_at && req.expires_at <= new Date().toISOString();
              const statusLabel = isExpired
                ? "Expired"
                : req.status === "approved"
                  ? "Approved"
                  : req.status === "rejected"
                    ? "Rejected"
                    : "Pending approval";
              return (
                <div className="sub-history-row" key={req.id}>
                  <div>
                    <strong>{planName} · ETB {req.amount_etb}</strong>
                    <small>
                      {req.payment_method.toUpperCase()} · Ref: <code>{req.transaction_reference}</code>
                    </small>
                    {req.status === "approved" && req.expires_at ? (
                      <small>Valid until {new Date(req.expires_at).toLocaleDateString()}</small>
                    ) : null}
                    {req.admin_note ? <small>Note: {req.admin_note}</small> : null}
                  </div>
                  <span className={`sub-status-badge status-${isExpired ? "expired" : req.status}`}>
                    {statusLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
