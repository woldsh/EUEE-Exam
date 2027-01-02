"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getStreamLabel } from "@/lib/streams";
import type { AcademicStream } from "@/lib/supabase/database.types";
import { hasStreamAccess } from "@/lib/subscriptions";
import type { UserAccessStatus } from "@/lib/subscriptions-server";
import { useLanguage } from "@/components/providers/language-provider";

export function SubscribeBanner({
  courseSlug,
  courseName,
  courseStream = "both",
  streamParam,
}: {
  courseSlug: string;
  courseName: string;
  courseStream?: AcademicStream;
  streamParam?: string | null;
}) {
  const [access, setAccess] = useState<UserAccessStatus | null>(null);
  const [promo, setPromo] = useState<{
    code: string;
    kind: "discount_percent" | "discount_fixed" | "free_trial";
    discountValue: number;
    trialDays: number;
    stream: AcademicStream;
    expiresAt?: string | null;
  } | null>(null);
  const { t } = useLanguage();

  useEffect(() => {
    let active = true;
    const refresh = () => {
      void fetch("/api/subscriptions", { cache: "no-store" })
        .then((res) => (res.ok ? (res.json() as Promise<UserAccessStatus>) : null))
        .then((body) => {
          if (active && body) setAccess(body);
        })
        .catch(() => undefined);
    };
    refresh();
    void fetch("/api/promo-codes/active", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ promos?: (typeof promo)[] }>) : null))
      .then((body) => {
        if (!active || !body?.promos?.length) return;
        const match = body.promos.find(
          (p) => p && (p.stream === "both" || courseStream === "both" || p.stream === courseStream),
        );
        if (match) setPromo(match);
      })
      .catch(() => undefined);
    const intervalId = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [courseStream]);

  const targetStream =
    streamParam === "natural-science" || streamParam === "social-science"
      ? streamParam
      : courseStream === "natural-science" || courseStream === "social-science"
        ? courseStream
        : null;

  const query = new URLSearchParams({ course: courseSlug });
  if (targetStream) query.set("stream", targetStream);
  const subscribeHref = `/subscribe?${query.toString()}`;

  const unlockedForCourse = hasStreamAccess(access, courseStream);

  if (unlockedForCourse && access) {
    const matchingPlan =
      access.activePlans?.find(
        (p) => p.stream === "both" || (courseStream !== "both" && p.stream === courseStream),
      ) ?? access.activePlan;

    return (
      <div className="sub-active-card" role="status">
        <span className="sub-active-icon" aria-hidden="true">✓</span>
        <div>
          <strong>
            {targetStream ? `${t(getStreamLabel(targetStream))} ${t("Unlocked")}` : t("Access Unlocked")}
          </strong>
          <small>
            {access.isAdmin
              ? t("Admin access active for all streams & exams.")
              : matchingPlan
                ? `${matchingPlan.planName} (${t(getStreamLabel(matchingPlan.stream))}) ${t("until")} ${new Date(matchingPlan.expiresAt).toLocaleDateString()}.`
                : `${t("All")} ${courseName} ${t("exams & questions unlocked.")}`}
          </small>
        </div>
      </div>
    );
  }

  if (
    access?.pendingRequest &&
    (!targetStream ||
      access.pendingRequest.stream === "both" ||
      access.pendingRequest.stream === targetStream)
  ) {
    return (
      <div className="sub-pending-card" role="status">
        <span className="sub-banner-icon is-pending" aria-hidden="true">⏳</span>
        <div className="sub-banner-copy">
          <strong>{t("Payment Verification Pending")}</strong>
          <small>
            {t(getStreamLabel(access.pendingRequest.stream))} · {access.pendingRequest.planName} (ETB{" "}
            {access.pendingRequest.amountEtb})
          </small>
        </div>
        <Link href={subscribeHref} className="sub-banner-btn is-muted">
          {t("View")} →
        </Link>
      </div>
    );
  }

  return (
    <div className="sub-banner-wrap">
      <div className="sub-banner-card">
        <span className="sub-banner-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <path d="m2 17 3-11 5 5 2-6 2 6 5-5 3 11Z" />
            <path d="M2 17h20v2a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1Z" />
          </svg>
        </span>
        <div className="sub-banner-copy">
          <strong>
            {targetStream ? `${t("Unlock")} ${t(getStreamLabel(targetStream))}!` : t("Unlock Full Access!")}
          </strong>
          <small>
            {promo
              ? promo.kind === "free_trial"
                ? `🎁 ${promo.trialDays} days FREE · ${promo.code}${promo.expiresAt ? ` · ends ${new Date(promo.expiresAt).toLocaleDateString()}` : ""}`
                : promo.kind === "discount_percent"
                  ? `🔥 ${promo.discountValue}% OFF · ${promo.code}${promo.expiresAt ? ` · limited time` : ""}`
                  : `🔥 ETB ${promo.discountValue} OFF · ${promo.code}${promo.expiresAt ? ` · limited time` : ""}`
              : t("All exams & answers in one plan.")}
          </small>
        </div>
        <Link href={subscribeHref} className="sub-banner-btn">
          {t("Subscribe")} →
        </Link>
      </div>
    </div>
  );
}
