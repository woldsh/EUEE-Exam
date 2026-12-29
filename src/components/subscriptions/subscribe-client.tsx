"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  PAYMENT_METHODS,
  SUBSCRIPTION_PLANS,
  type PaymentMethod,
  type SubscriptionPlan,
} from "@/lib/subscriptions";
import type { UserAccessStatus } from "@/lib/subscriptions-server";

export function SubscribeClient({
  courseSlug,
  courseName,
  streamParam,
}: {
  courseSlug: string | null;
  courseName: string | null;
  streamParam: string | null;
}) {
  const [access, setAccess] = useState<UserAccessStatus | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("telebirr");
  const [transactionRef, setTransactionRef] = useState("");
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  const backHref = courseSlug
    ? `/subjects/${courseSlug}${streamParam ? `?stream=${encodeURIComponent(streamParam)}` : ""}`
    : "/subjects";

  async function refreshAccess() {
    try {
      const res = await fetch("/api/subscriptions", { cache: "no-store" });
      if (res.ok) {
        setAccess((await res.json()) as UserAccessStatus);
      }
    } catch {
      // ignore transient error
    }
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/subscriptions", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<UserAccessStatus>) : null))
      .then((body) => {
        if (active && body) setAccess(body);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  async function copyText(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(key);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      setCopiedField(null);
    }
  }

  async function handleSubmitPayment(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedPlan) return;
    setNotice(null);

    const ref = transactionRef.trim();
    if (ref.length < 3) {
      setNotice({ type: "error", text: "Enter the transaction reference from your receipt." });
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planCode: selectedPlan.code,
          paymentMethod,
          transactionReference: ref,
          subjectSlug: courseSlug,
        }),
      });
      const body = (await response.json()) as { message?: string; error?: string };
      if (!response.ok) {
        throw new Error(body.error ?? "Could not submit your payment reference.");
      }
      setNotice({
        type: "ok",
        text: body.message ?? "Payment reference submitted! Access activates after admin verification.",
      });
      setTransactionRef("");
      setSelectedPlan(null);
      await refreshAccess();
    } catch (caught) {
      setNotice({
        type: "error",
        text: caught instanceof Error ? caught.message : "Could not submit your payment reference.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  const activeMethod = PAYMENT_METHODS[paymentMethod];

  return (
    <div className="exam-screen-shell sub-page-shell">
      <header className="exam-topbar">
        {selectedPlan ? (
          <button type="button" className="exam-back-btn" onClick={() => setSelectedPlan(null)}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M19 12H5M12 19l-7-7 7-7" />
            </svg>
            Plans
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
        <div className="sub-active-card" role="status">
          <span className="sub-active-icon" aria-hidden="true">✓</span>
          <div>
            <strong>Full Access Active</strong>
            <small>
              {access.isAdmin
                ? "You have admin full access to all courses, exams, and questions."
                : access.activePlan
                  ? `${access.activePlan.planName} plan active until ${new Date(access.activePlan.expiresAt).toLocaleDateString()}. Submitting a new plan will extend your access.`
                  : "All exams and questions are unlocked."}
            </small>
          </div>
        </div>
      ) : null}

      {access?.pendingRequest && !selectedPlan ? (
        <div className="sub-pending-card" role="status">
          <span className="sub-banner-icon is-pending" aria-hidden="true">⏳</span>
          <div className="sub-banner-copy">
            <strong>Payment verification pending</strong>
            <small>
              {access.pendingRequest.planName} · ETB {access.pendingRequest.amountEtb} ·{" "}
              {access.pendingRequest.paymentMethod.toUpperCase()} · Ref:{" "}
              <code>{access.pendingRequest.transactionReference}</code>
            </small>
          </div>
        </div>
      ) : null}

      {notice ? (
        <p className={`sub-notice ${notice.type === "error" ? "is-error" : "is-ok"}`} role="status">
          {notice.text}
        </p>
      ) : null}

      {!selectedPlan ? (
        <>
          <section className="sub-hero-card">
            <span className="sub-hero-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
                <path d="m9 12 2 2 4-4" />
              </svg>
            </span>
            <div>
              <h2>Unlock {courseName ?? "Full Access"}</h2>
              <p>Choose a plan below for full access to all exams, questions, and answers.</p>
            </div>
          </section>

          <div className="sub-section-head">
            <div>
              <h3>Available plans</h3>
              <p>Choose a duration, then follow the payment steps.</p>
            </div>
            <span className="ref-header-pill">{SUBSCRIPTION_PLANS.length} plans</span>
          </div>

          <div className="sub-plans-list">
            {SUBSCRIPTION_PLANS.map((plan) => (
              <article className={`sub-plan-card${plan.badge === "Popular" ? " is-popular" : ""}`} key={plan.code}>
                <div className="sub-plan-top">
                  <h4>{plan.name}</h4>
                  {plan.badge ? <span className="sub-plan-badge">{plan.badge}</span> : null}
                </div>
                <div className="sub-plan-chips">
                  <span className="sub-chip">
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="9" />
                      <path d="M12 7v5l3 2" />
                    </svg>
                    {plan.durationLabel}
                  </span>
                  <span className="sub-chip is-blue">{courseName ?? "All Courses"}</span>
                </div>
                <div className="sub-plan-price">
                  <strong>ETB {plan.amountEtb}</strong>
                  <span>{plan.billingLabel}</span>
                </div>
                <button
                  type="button"
                  className="sub-choose-btn"
                  onClick={() => {
                    setSelectedPlan(plan);
                    setNotice(null);
                  }}
                >
                  Choose this plan →
                </button>
              </article>
            ))}
          </div>

          <p className="sub-footnote">
            Payments are verified before access is activated. Keep your transaction reference until your subscription is approved.
          </p>
        </>
      ) : (
        <form className="sub-payment-card" onSubmit={(event) => void handleSubmitPayment(event)}>
          <div className="sub-pay-intro">
            <h2>Payment instructions</h2>
            <p>Send the exact amount below, then enter your transaction reference.</p>
          </div>

          <div className="sub-pay-amount-box">
            <span>Payment amount</span>
            <strong>ETB {selectedPlan.amountEtb}</strong>
            <small>
              {selectedPlan.name} · {selectedPlan.durationLabel}
            </small>
          </div>

          <div className="sub-method-section">
            <span className="sub-field-label">Payment method</span>
            <div className="sub-method-grid" role="radiogroup" aria-label="Choose payment method">
              {(["telebirr", "cbe"] as const).map((methodKey) => {
                const method = PAYMENT_METHODS[methodKey];
                const active = paymentMethod === methodKey;
                return (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={active}
                    key={methodKey}
                    className={`sub-method-card${active ? " active" : ""}`}
                    onClick={() => setPaymentMethod(methodKey)}
                  >
                    <strong>{method.label}</strong>
                    <small>{method.subtitle}</small>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="sub-account-details">
            <div className="sub-account-row">
              <div>
                <span className="sub-account-label">{activeMethod.numberLabel}</span>
                <strong className="sub-account-value">{activeMethod.accountNumber}</strong>
              </div>
              <button
                type="button"
                className="sub-copy-btn"
                onClick={() => void copyText(activeMethod.copyValue, activeMethod.id)}
              >
                {copiedField === activeMethod.id ? "Copied ✓" : "Copy"}
              </button>
            </div>
            <div className="sub-account-row">
              <div>
                <span className="sub-account-label">Account name</span>
                <strong className="sub-account-value">{activeMethod.accountName}</strong>
              </div>
            </div>
          </div>

          <div className="sub-alt-bank-note">
            <strong>Both payment accounts:</strong>
            <small>Telebirr: <code>251 921843172</code> · CBE: <code>1000279474493</code> · Name: <strong>esayas</strong></small>
          </div>

          <label className="sub-ref-field">
            <span>
              Transaction reference <strong className="sub-required">*</strong>
            </span>
            <input
              type="text"
              required
              minLength={3}
              maxLength={100}
              placeholder="Enter the reference from your receipt"
              value={transactionRef}
              onChange={(event) => setTransactionRef(event.target.value)}
            />
            <small>We use this reference to verify your payment.</small>
          </label>

          <button type="submit" className="exam-start-btn" disabled={submitting}>
            {submitting ? "Submitting reference…" : "Submit Payment Reference →"}
          </button>

          <p className="sub-footnote">
            Payments are verified before access is activated. Keep your transaction reference until your subscription is approved.
          </p>
        </form>
      )}
    </div>
  );
}
