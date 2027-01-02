"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { getStreamLabel, type StreamSlug } from "@/lib/streams";
import {
  PAYMENT_METHODS,
  SUBSCRIPTION_PLANS,
  type PaymentMethod,
  type SubscriptionPlan,
} from "@/lib/subscriptions";
import type { UserAccessStatus } from "@/lib/subscriptions-server";
import { useLanguage } from "@/components/providers/language-provider";

const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

export function SubscribeClient({
  courseSlug,
  courseName,
  streamParam,
  initialGroupCode = null,
  initialPromoCode = null,
}: {
  courseSlug: string | null;
  courseName: string | null;
  streamParam: string | null;
  initialGroupCode?: string | null;
  initialPromoCode?: string | null;
}) {
  const { t } = useLanguage();
  const [plans, setPlans] = useState<readonly SubscriptionPlan[]>(SUBSCRIPTION_PLANS);
  const [access, setAccess] = useState<UserAccessStatus | null>(null);
  const [selectedStream, setSelectedStream] = useState<StreamSlug>(
    streamParam === "social-science" ? "social-science" : "natural-science",
  );
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("telebirr");
  const [transactionRef, setTransactionRef] = useState("");
  const [resubmissionId, setResubmissionId] = useState<string | null>(null);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  // Promo / coupon state
  const [availablePromos, setAvailablePromos] = useState<
    {
      code: string;
      kind: "discount_percent" | "discount_fixed" | "free_trial";
      discountValue: number;
      trialDays: number;
      stream: "natural-science" | "social-science" | "both";
      note: string | null;
      remainingUses: number | null;
      expiresAt: string | null;
    }[]
  >([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [promoInput, setPromoInput] = useState(initialPromoCode ?? "");
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    kind: "discount_percent" | "discount_fixed" | "free_trial";
    discountValue: number;
    trialDays: number;
  } | null>(null);
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoMsg, setPromoMsg] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  // Group / class bundle state (3-5 friends)
  const [groupSize, setGroupSize] = useState(3);
  const [activeGroup, setActiveGroup] = useState<{
    code: string;
    stream: StreamSlug;
    plan_code: string;
    target_size: number;
    discount_percent: number;
    membersCount: number;
  } | null>(null);
  const [groupBusy, setGroupBusy] = useState(false);
  const [groupJoinInput, setGroupJoinInput] = useState(initialGroupCode ?? "");
  const [groupMsg, setGroupMsg] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  const backHref = courseSlug
    ? `/subjects/${courseSlug}${streamParam ? `?stream=${encodeURIComponent(streamParam)}` : ""}`
    : "/subjects";

  const refreshAccess = useCallback(async () => {
    try {
      const res = await fetch("/api/subscriptions", { cache: "no-store" });
      if (res.ok) {
        setAccess((await res.json()) as UserAccessStatus);
      }
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    let active = true;
    void fetch("/api/subscriptions/plans", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ plans?: SubscriptionPlan[] }>) : null))
      .then((body) => {
        if (active && body?.plans?.length) setPlans(body.plans);
      })
      .catch(() => undefined);
    void fetch("/api/subscriptions", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<UserAccessStatus>) : null))
      .then((body) => {
        if (active && body) setAccess(body);
      })
      .catch(() => undefined);
    void fetch("/api/promo-codes/active", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ promos?: typeof availablePromos }>) : null))
      .then((body) => {
        if (active && body?.promos) setAvailablePromos(body.promos);
      })
      .catch(() => undefined);
    if (initialGroupCode) {
      void fetch(`/api/group-bundles?code=${encodeURIComponent(initialGroupCode)}`, { cache: "no-store" })
        .then((res) => (res.ok ? (res.json() as Promise<{ bundle?: typeof activeGroup }>) : null))
        .then((body) => {
          if (active && body?.bundle) {
            setActiveGroup(body.bundle);
            setSelectedStream(body.bundle.stream);
            setGroupMsg({
              type: "ok",
              text: `Joined group preview ${body.bundle.code} (${body.bundle.discount_percent}% off · ${body.bundle.membersCount}/${body.bundle.target_size} friends).`,
            });
          }
        })
        .catch(() => undefined);
    }
    return () => {
      active = false;
    };
  }, [initialGroupCode]);

  useEffect(() => {
    const refresh = () => void refreshAccess();
    const intervalId = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [refreshAccess]);

  useEffect(() => {
    const hasTimedPromo = availablePromos.some((p) => Boolean(p.expiresAt));
    if (!hasTimedPromo) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [availablePromos]);

  function formatCountdown(iso: string | null): string | null {
    if (!iso) return null;
    const diff = Date.parse(iso) - nowMs;
    if (Number.isNaN(diff) || diff <= 0) return null;
    const totalSec = Math.floor(diff / 1000);
    const d = Math.floor(totalSec / 86400);
    const h = Math.floor((totalSec % 86400) / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    if (d > 0) return `${d}d ${h}h ${m}m left`;
    if (h > 0) return `${h}h ${m}m ${s}s left`;
    return `${m}m ${s}s left`;
  }

  useEffect(() => {
    return () => {
      if (receiptPreviewUrl) URL.revokeObjectURL(receiptPreviewUrl);
    };
  }, [receiptPreviewUrl]);

  function handleSelectReceipt(file: File | undefined) {
    setNotice(null);
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setNotice({ type: "error", text: "Please select an image file (JPG, PNG, or WebP)." });
      return;
    }
    if (file.size > MAX_RECEIPT_BYTES) {
      setNotice({ type: "error", text: "Receipt screenshot must be 5 MB or smaller." });
      return;
    }
    if (receiptPreviewUrl) URL.revokeObjectURL(receiptPreviewUrl);
    setReceiptFile(file);
    setReceiptPreviewUrl(URL.createObjectURL(file));
  }

  function clearReceipt() {
    if (receiptPreviewUrl) URL.revokeObjectURL(receiptPreviewUrl);
    setReceiptFile(null);
    setReceiptPreviewUrl(null);
  }

  async function copyText(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(key);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      setCopiedField(null);
    }
  }

  async function handleValidatePromo(redeemTrial = false, codeOverride?: string) {
    const code = (codeOverride ?? promoInput).trim().toUpperCase();
    if (!code) return;
    if (codeOverride) setPromoInput(code);
    setPromoBusy(true);
    setPromoMsg(null);
    try {
      const res = await fetch("/api/promo-codes/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          stream: selectedStream,
          planCode: selectedPlan?.code,
          redeemTrial,
        }),
      });
      const body = (await res.json()) as {
        activated?: boolean;
        message?: string;
        code?: string;
        kind?: "discount_percent" | "discount_fixed" | "free_trial";
        discountValue?: number;
        trialDays?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(body.error ?? "Invalid promo code.");
      if (body.activated) {
        setPromoMsg({ type: "ok", text: body.message ?? "Free trial activated!" });
        setAppliedPromo(null);
        setPromoInput("");
        await refreshAccess();
      } else if (body.code && body.kind) {
        setAppliedPromo({
          code: body.code,
          kind: body.kind,
          discountValue: body.discountValue ?? 0,
          trialDays: body.trialDays ?? 0,
        });
        setActiveGroup(null);
        setPromoMsg({
          type: "ok",
          text:
            body.kind === "free_trial"
              ? `Code ${body.code} grants ${body.trialDays} free days! Tap "Activate Free Trial".`
              : body.kind === "discount_percent"
                ? `Applied ${body.code}: ${body.discountValue}% off!`
                : `Applied ${body.code}: ETB ${body.discountValue} off!`,
        });
      }
    } catch (err) {
      setPromoMsg({ type: "error", text: err instanceof Error ? err.message : "Could not check code." });
    } finally {
      setPromoBusy(false);
    }
  }

  async function handleCreateGroup(planCode: string) {
    setGroupBusy(true);
    setGroupMsg(null);
    try {
      const res = await fetch("/api/group-bundles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create", stream: selectedStream, planCode, targetSize: groupSize }),
      });
      const body = (await res.json()) as { bundle?: NonNullable<typeof activeGroup>; error?: string };
      if (!res.ok || !body.bundle) throw new Error(body.error ?? "Could not create group bundle.");
      setActiveGroup(body.bundle);
      setAppliedPromo(null);
      setGroupMsg({
        type: "ok",
        text: `Group ${body.bundle.code} created! Share link for ${body.bundle.discount_percent}% off each.`,
      });
    } catch (err) {
      setGroupMsg({ type: "error", text: err instanceof Error ? err.message : "Could not create group." });
    } finally {
      setGroupBusy(false);
    }
  }

  async function handleJoinGroup() {
    const code = groupJoinInput.trim().toUpperCase();
    if (!code) return;
    setGroupBusy(true);
    setGroupMsg(null);
    try {
      const res = await fetch("/api/group-bundles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "join", code }),
      });
      const body = (await res.json()) as { bundle?: NonNullable<typeof activeGroup>; error?: string };
      if (!res.ok || !body.bundle) throw new Error(body.error ?? "Could not join group.");
      setActiveGroup(body.bundle);
      setSelectedStream(body.bundle.stream);
      setAppliedPromo(null);
      setGroupMsg({
        type: "ok",
        text: `Joined group ${body.bundle.code} (${body.bundle.discount_percent}% off · ${body.bundle.membersCount}/${body.bundle.target_size} friends).`,
      });
    } catch (err) {
      setGroupMsg({ type: "error", text: err instanceof Error ? err.message : "Could not join group." });
    } finally {
      setGroupBusy(false);
    }
  }

  function computePayable(plan: SubscriptionPlan) {
    if (activeGroup && activeGroup.plan_code === plan.code && activeGroup.stream === selectedStream) {
      const off = Math.min(plan.amountEtb - 1, Math.round((plan.amountEtb * activeGroup.discount_percent) / 100));
      return { finalEtb: Math.max(1, plan.amountEtb - off), discountEtb: off, label: `Group ${activeGroup.code} (-${activeGroup.discount_percent}%)` };
    }
    if (appliedPromo && appliedPromo.kind !== "free_trial") {
      const off =
        appliedPromo.kind === "discount_percent"
          ? Math.min(plan.amountEtb - 1, Math.round((plan.amountEtb * appliedPromo.discountValue) / 100))
          : Math.min(plan.amountEtb - 1, appliedPromo.discountValue);
      return { finalEtb: Math.max(1, plan.amountEtb - off), discountEtb: off, label: `Promo ${appliedPromo.code} (-ETB ${off})` };
    }
    return { finalEtb: plan.amountEtb, discountEtb: 0, label: null };
  }

  async function handleSubmitPayment(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedPlan) return;
    setNotice(null);

    const ref = transactionRef.trim();
    if (!receiptFile && ref.length < 3) {
      setNotice({
        type: "error",
        text: "Please upload your payment receipt screenshot or enter your transaction reference.",
      });
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("planCode", selectedPlan.code);
      formData.append("stream", selectedStream);
      formData.append("paymentMethod", paymentMethod);
      if (ref) formData.append("transactionReference", ref);
      if (resubmissionId) formData.append("resubmissionOf", resubmissionId);
      if (appliedPromo && appliedPromo.kind !== "free_trial") formData.append("promoCode", appliedPromo.code);
      if (activeGroup && activeGroup.plan_code === selectedPlan.code && activeGroup.stream === selectedStream) {
        formData.append("groupBundleCode", activeGroup.code);
      }
      if (courseSlug) formData.append("subjectSlug", courseSlug);
      if (receiptFile) formData.append("receipt", receiptFile);

      const response = await fetch("/api/subscriptions", {
        method: "POST",
        body: formData,
      });
      const body = (await response.json()) as { message?: string; error?: string };
      if (!response.ok) {
        throw new Error(body.error ?? "Could not submit your payment receipt.");
      }
      setNotice({
        type: "ok",
        text: body.message ?? "Receipt sent to admin on Telegram! Access activates after approval.",
      });
      setTransactionRef("");
      setResubmissionId(null);
      clearReceipt();
      setSelectedPlan(null);
      await refreshAccess();
    } catch (caught) {
      setNotice({
        type: "error",
        text: caught instanceof Error ? caught.message : "Could not submit your payment receipt.",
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
          <button
            type="button"
            className="exam-back-btn"
            onClick={() => {
              setSelectedPlan(null);
              setResubmissionId(null);
            }}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M19 12H5M12 19l-7-7 7-7" />
            </svg>
            {t("Plans")}
          </button>
        ) : (
          <Link href={backHref} className="exam-back-btn">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M19 12H5M12 19l-7-7 7-7" />
            </svg>
            {t("Back")}
          </Link>
        )}
        <h1 className="exam-topbar-title">
          {selectedPlan ? t("Payment instructions") : t("Subscription plans")}
        </h1>
      </header>

      {access?.hasFullAccess ? (
        <div className="sub-active-card" role="status">
          <span className="sub-active-icon" aria-hidden="true">✓</span>
          <div>
            <strong>{t("Full Access Active")}</strong>
            <small>
              {access.isAdmin
                ? t("You have admin full access to all courses, exams, and questions.")
                : access.activePlan
                  ? `${access.activePlan.planName} ${t("plan active until")} ${new Date(access.activePlan.expiresAt).toLocaleDateString()}. ${t("Submitting a new plan will extend your access.")}`
                  : t("All exams and questions are unlocked.")}
            </small>
          </div>
        </div>
      ) : null}

      {access?.receipts.length ? (
        <section className="sub-active-card" aria-label="Payment receipts">
          <div>
            <strong>{t("Payment receipts")}</strong>
            {access.receipts.map((receipt) => (
              <small key={receipt.id}>
                {receipt.receiptNumber} · {receipt.planName} · ETB {receipt.amountEtb} ·{" "}
                {new Date(receipt.issuedAt).toLocaleDateString()}
              </small>
            ))}
          </div>
        </section>
      ) : null}

      {access?.pendingRequest && !selectedPlan ? (
        <div className="sub-pending-card" role="status">
          <span className="sub-banner-icon is-pending" aria-hidden="true">⏳</span>
          <div className="sub-banner-copy">
            <strong>{t("Payment verification pending")}</strong>
            <small>
              {access.pendingRequest.planName} · ETB {access.pendingRequest.amountEtb} ·{" "}
              {access.pendingRequest.paymentMethod.toUpperCase()} · Ref:{" "}
              <code>{access.pendingRequest.transactionReference}</code>
            </small>
          </div>
        </div>
      ) : null}

      {access?.rejectedRequest && !selectedPlan ? (
        <div className="sub-pending-card" role="status">
          <span className="sub-banner-icon is-pending" aria-hidden="true">!</span>
          <div className="sub-banner-copy">
            <strong>{t("Payment request rejected")}</strong>
            <small>
              {access.rejectedRequest.planName} · {access.rejectedRequest.adminNote || "Please review your payment details and submit the receipt again."}
            </small>
          </div>
          <button
            type="button"
            className="sub-banner-btn"
            onClick={() => {
              const rejected = access.rejectedRequest;
              if (!rejected) return;
              const plan = plans.find((item) => item.code === rejected.planCode);
              if (!plan) {
                setNotice({ type: "error", text: "The rejected plan is no longer available. Please contact support." });
                return;
              }
              setSelectedPlan(plan);
              setSelectedStream(rejected.stream === "social-science" ? "social-science" : "natural-science");
              setPaymentMethod(rejected.paymentMethod);
              setTransactionRef(rejected.transactionReference);
              setResubmissionId(rejected.id);
              setNotice(null);
            }}
          >
            {t("Resubmit")} →
          </button>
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
              <h2>{t("Unlock")} {t(getStreamLabel(selectedStream))}</h2>
              <p>
                {courseName ? `${t("Subscribing unlocks")} ${courseName} ${t("and all exams in")} ${t(getStreamLabel(selectedStream))}.` : `${t("Choose your stream and plan below. Subscribing unlocks all exams, questions & answers in")} ${t(getStreamLabel(selectedStream))}.`}
              </p>
            </div>
          </section>

          <div className="sub-stream-picker" role="radiogroup" aria-label="Select stream to unlock">
            {(["natural-science", "social-science"] as const).map((slug) => {
              const active = selectedStream === slug;
              return (
                <button
                  type="button"
                  role="radio"
                  aria-checked={active}
                  key={slug}
                  className={`sub-stream-btn${active ? " active" : ""}`}
                  onClick={() => setSelectedStream(slug)}
                >
                  {slug === "natural-science" ? `🔬 ${t("Natural Science")}` : `🌍 ${t("Social Science")}`}
                </button>
              );
            })}
          </div>

          {/* Active Promo Offer Banner (visible to students automatically!) */}
          {(() => {
            const matchingPromos = availablePromos.filter(
              (p) =>
                (p.stream === "both" || p.stream === selectedStream) &&
                (!p.expiresAt || Date.parse(p.expiresAt) > nowMs),
            );
            if (matchingPromos.length === 0) return null;
            return (
              <div className="sub-promo-signals" aria-label="Active promo offers">
                {matchingPromos.map((p) => {
                  const isApplied = appliedPromo?.code === p.code;
                  const countdown = formatCountdown(p.expiresAt);
                  const offerLabel =
                    p.kind === "free_trial"
                      ? `${p.trialDays} DAYS FREE`
                      : p.kind === "discount_percent"
                        ? `${p.discountValue}% OFF`
                        : `ETB ${p.discountValue} OFF`;
                  return (
                    <button
                      type="button"
                      key={p.code}
                      className={`sub-promo-signal-card${isApplied ? " is-applied" : ""}`}
                      disabled={promoBusy}
                      onClick={() =>
                        void handleValidatePromo(p.kind === "free_trial" && isApplied, p.code)
                      }
                    >
                      <span className="sub-promo-signal-badge">{offerLabel}</span>
                      <span className="sub-promo-signal-copy">
                        <strong>
                          {p.kind === "free_trial" ? "🎁 Free Trial" : "🔥 Special Offer"} · Code:{" "}
                          <code>{p.code}</code>
                        </strong>
                        <small>
                          {p.note ? `${p.note} · ` : ""}
                          {countdown ? `⏱ ${countdown} · ` : ""}
                          {p.remainingUses !== null ? `${p.remainingUses} left · ` : ""}
                          {isApplied
                            ? p.kind === "free_trial"
                              ? "Tap again to activate now!"
                              : "Applied to plans below ✓"
                            : "Tap to apply"}
                        </small>
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })()}

          <div className="sub-section-head">
            <div>
              <h3>{t("Available plans")}</h3>
              <p>{t("Choose a duration, then follow the payment steps.")}</p>
            </div>
            <span className="ref-header-pill">{plans.length} plans</span>
          </div>

          <div className="sub-plans-list">
            {plans.map((plan) => (
              <article className={`sub-plan-card${plan.badge === "Popular" ? " is-popular" : ""}`} key={plan.code}>
                <div className="sub-plan-top">
                  <h4>{plan.name}</h4>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    {computePayable(plan).discountEtb > 0 ? (
                      <span className="sub-discount-badge">
                        {activeGroup && activeGroup.plan_code === plan.code && activeGroup.stream === selectedStream
                          ? `-${activeGroup.discount_percent}% OFF`
                          : appliedPromo?.kind === "discount_percent"
                            ? `-${appliedPromo.discountValue}% OFF`
                            : `-ETB ${computePayable(plan).discountEtb}`}
                      </span>
                    ) : null}
                    {plan.badge ? <span className="sub-plan-badge">{plan.badge}</span> : null}
                  </div>
                </div>
                <div className="sub-plan-chips">
                  <span className="sub-chip">
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="9" />
                      <path d="M12 7v5l3 2" />
                    </svg>
                    {plan.durationLabel}
                  </span>
                  <span className="sub-chip is-blue">{getStreamLabel(selectedStream)}</span>
                </div>
                <div className="sub-plan-price">
                  {computePayable(plan).discountEtb > 0 ? (
                    <>
                      <strong>ETB {computePayable(plan).finalEtb}</strong>
                      <span style={{ textDecoration: "line-through", opacity: 0.65 }}>ETB {plan.amountEtb}</span>
                    </>
                  ) : (
                    <>
                      <strong>ETB {plan.amountEtb}</strong>
                      <span>{plan.billingLabel}</span>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  className="sub-choose-btn"
                  onClick={() => {
                    setSelectedPlan(plan);
                    setResubmissionId(null);
                    setNotice(null);
                  }}
                >
                  Choose this plan →
                </button>
              </article>
            ))}
          </div>

          {/* Promo / Trial Code Box */}
          <section className="sub-addon-card">
            <h4>🎟 Have a promo or free-trial code?</h4>
            <div className="sub-addon-row">
              <input
                type="text"
                placeholder="e.g. EUEE50 or TRIAL7"
                value={promoInput}
                onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
              />
              <button
                type="button"
                className="sub-copy-btn"
                disabled={promoBusy || !promoInput.trim()}
                onClick={() => void handleValidatePromo(false)}
              >
                {promoBusy ? "…" : "Apply"}
              </button>
            </div>
            {appliedPromo?.kind === "free_trial" ? (
              <button
                type="button"
                className="sub-choose-btn"
                disabled={promoBusy}
                onClick={() => void handleValidatePromo(true)}
              >
                🎉 Activate {appliedPromo.trialDays}-Day Free Trial Now →
              </button>
            ) : null}
            {promoMsg ? (
              <small className={`sub-addon-msg ${promoMsg.type === "error" ? "is-err" : "is-ok"}`}>{promoMsg.text}</small>
            ) : null}
          </section>

          {/* Group / Class Bundle Box */}
          <section className="sub-addon-card">
            <h4>👥 Class / Friends Group Discount (up to 25% off)</h4>
            <small className="sub-addon-sub">Subscribe with 3–5 friends: 3 friends = 15% off · 4 = 20% off · 5 = 25% off.</small>
            {activeGroup ? (
              <div className="sub-group-active">
                <div>
                  <strong>Group {activeGroup.code}</strong>
                  <small>
                    {activeGroup.discount_percent}% off · {activeGroup.membersCount}/{activeGroup.target_size} friends · {getStreamLabel(activeGroup.stream)}
                  </small>
                </div>
                <button
                  type="button"
                  className="sub-copy-btn"
                  onClick={() =>
                    void copyText(
                      `${window.location.origin}/subscribe?group=${encodeURIComponent(activeGroup.code)}&stream=${encodeURIComponent(activeGroup.stream)}`,
                      "groupLink",
                    )
                  }
                >
                  {copiedField === "groupLink" ? "Copied ✓" : "Copy link"}
                </button>
              </div>
            ) : (
              <>
                <div className="sub-group-sizes">
                  {([3, 4, 5] as const).map((sz) => (
                    <button
                      type="button"
                      key={sz}
                      className={`admin-mode-pill${groupSize === sz ? " active" : ""}`}
                      onClick={() => setGroupSize(sz)}
                    >
                      {sz} friends (-{sz === 3 ? 15 : sz === 4 ? 20 : 25}%)
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="admin-action admin-action-approve"
                  disabled={groupBusy}
                  onClick={() => void handleCreateGroup(plans[0]?.code ?? "monthly")}
                >
                  {groupBusy ? "Creating…" : "Create shareable group link"}
                </button>
                <div className="sub-addon-row">
                  <input
                    type="text"
                    placeholder="Or enter friend's code (GRP-…)"
                    value={groupJoinInput}
                    onChange={(e) => setGroupJoinInput(e.target.value.toUpperCase())}
                  />
                  <button
                    type="button"
                    className="sub-copy-btn"
                    disabled={groupBusy || !groupJoinInput.trim()}
                    onClick={() => void handleJoinGroup()}
                  >
                    Join
                  </button>
                </div>
              </>
            )}
            {groupMsg ? (
              <small className={`sub-addon-msg ${groupMsg.type === "error" ? "is-err" : "is-ok"}`}>{groupMsg.text}</small>
            ) : null}
          </section>

          <p className="sub-footnote">
            {t("Payments are verified before access is activated. Keep your transaction reference until your subscription is approved.")}
          </p>
        </>
      ) : (
        <form className="sub-payment-card" onSubmit={(event) => void handleSubmitPayment(event)}>
          <div className="sub-pay-intro">
            <h2>{resubmissionId ? t("Resubmit rejected payment") : t("Payment instructions")}</h2>
            <p>{t("Send the exact amount below, then upload your receipt screenshot (sent directly to admin on Telegram — not stored in the database).")}</p>
          </div>

          <div className="sub-pay-amount-box">
            <span>{t("Payment amount")}</span>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, flexWrap: "wrap" }}>
              <strong>ETB {computePayable(selectedPlan).finalEtb}</strong>
              {computePayable(selectedPlan).discountEtb > 0 ? (
                <span className="sub-discount-badge">
                  Save ETB {computePayable(selectedPlan).discountEtb}
                </span>
              ) : null}
            </div>
            <small>
              {getStreamLabel(selectedStream)} · {selectedPlan.name} · {selectedPlan.durationLabel}
              {computePayable(selectedPlan).label ? ` · ${computePayable(selectedPlan).label}` : ""}
            </small>
          </div>

          <div className="sub-method-section">
            <span className="sub-field-label">{t("Payment method")}</span>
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
                <span className="sub-account-label">{t("Account name")}</span>
                <strong className="sub-account-value">{activeMethod.accountName}</strong>
              </div>
            </div>
          </div>

          <div className="sub-alt-bank-note">
            <strong>{t("Both payment accounts:")}</strong>
            <small>Telebirr: <code>251 921843172</code> · CBE: <code>1000279474493</code> · Name: <strong>esayas</strong></small>
          </div>

          {/* Receipt Screenshot Upload — forwarded directly to Telegram Bot, NOT saved to DB */}
          <div className="sub-receipt-section">
            <span className="sub-field-label">
              Receipt screenshot image{" "}
              <small className="sub-label-hint">
                {resubmissionId ? "(required again for verification)" : "(recommended)"}
              </small>
            </span>

            {receiptPreviewUrl && receiptFile ? (
              <div className="sub-receipt-preview">
                <Image
                  src={receiptPreviewUrl}
                  alt="Selected payment receipt screenshot"
                  width={600}
                  height={600}
                  unoptimized
                  className="sub-receipt-img"
                />
                <div className="sub-receipt-meta">
                  <span>{receiptFile.name}</span>
                  <button type="button" className="sub-receipt-remove" onClick={clearReceipt}>
                    Remove
                  </button>
                </div>
              </div>
            ) : (
              <label className="sub-receipt-picker">
                <span className="sub-receipt-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="3" />
                    <circle cx="9" cy="9" r="2" />
                    <path d="m21 15-5-5L5 21" />
                  </svg>
                </span>
                <span className="sub-receipt-picker-copy">
                  <strong>{t("Tap to attach receipt screenshot")}</strong>
                  <small>JPG, PNG or WebP · Max 5 MB · {t("Sent directly to admin bot")}</small>
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => {
                    handleSelectReceipt(event.target.files?.[0]);
                    event.currentTarget.value = "";
                  }}
                />
              </label>
            )}
          </div>

          <label className="sub-ref-field">
            <span>
              Transaction reference {receiptFile ? <small className="sub-label-hint">(optional)</small> : <strong className="sub-required">*</strong>}
            </span>
            <input
              type="text"
              maxLength={100}
              placeholder="Enter the reference from your receipt"
              value={transactionRef}
              onChange={(event) => setTransactionRef(event.target.value)}
            />
            <small>{t("We use your receipt screenshot or reference to verify your payment.")}</small>
          </label>

          <button type="submit" className="exam-start-btn" disabled={submitting}>
            {submitting
              ? receiptFile
                ? t("Sending screenshot to admin…")
                : t("Submitting reference…")
              : receiptFile
                ? t("Send Receipt to Admin →")
                : t("Submit Payment Reference →")}
          </button>

          <p className="sub-footnote">
            Your screenshot is sent directly to the admin Telegram bot for fast approval and is not saved in the database.
          </p>
        </form>
      )}
    </div>
  );
}
