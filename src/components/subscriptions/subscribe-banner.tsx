"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { UserAccessStatus } from "@/lib/subscriptions-server";

export function SubscribeBanner({
  courseSlug,
  courseName,
  streamParam,
}: {
  courseSlug: string;
  courseName: string;
  streamParam?: string | null;
}) {
  const [access, setAccess] = useState<UserAccessStatus | null>(null);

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

  const query = new URLSearchParams({ course: courseSlug });
  if (streamParam) query.set("stream", streamParam);
  const subscribeHref = `/subscribe?${query.toString()}`;

  if (access?.hasFullAccess) {
    return (
      <div className="sub-active-card" role="status">
        <span className="sub-active-icon" aria-hidden="true">✓</span>
        <div>
          <strong>Full Access Unlocked</strong>
          <small>
            {access.isAdmin
              ? "Admin access active for all exams & questions."
              : access.activePlan
                ? `${access.activePlan.planName} plan active until ${new Date(access.activePlan.expiresAt).toLocaleDateString()}.`
                : `All ${courseName} exams & questions unlocked.`}
          </small>
        </div>
      </div>
    );
  }

  if (access?.pendingRequest) {
    return (
      <div className="sub-pending-card" role="status">
        <span className="sub-banner-icon is-pending" aria-hidden="true">⏳</span>
        <div className="sub-banner-copy">
          <strong>Payment Verification Pending</strong>
          <small>
            {access.pendingRequest.planName} (ETB {access.pendingRequest.amountEtb}) · Ref:{" "}
            <code>{access.pendingRequest.transactionReference}</code>
          </small>
        </div>
        <Link href={subscribeHref} className="sub-banner-btn is-muted">
          View →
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
          <strong>Unlock Full Access!</strong>
          <small>All exams, questions &amp; answers in one plan.</small>
        </div>
        <Link href={subscribeHref} className="sub-banner-btn">
          Subscribe →
        </Link>
      </div>
    </div>
  );
}
