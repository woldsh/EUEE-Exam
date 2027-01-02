"use client";

import { useCallback, useEffect, useState } from "react";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { getStreamLabel } from "@/lib/streams";
import type { AcademicStream } from "@/lib/supabase/database.types";

type ChartPoint = {
  date?: string;
  monthKey?: string;
  label: string;
  revenueEtb: number;
  count: number;
};

type AnalyticsData = {
  generatedAt: string;
  freeQuestionLimit: number;
  summary: {
    totalRevenueEtb: number;
    monthRevenueEtb: number;
    last30DaysRevenueEtb: number;
    totalApprovedPayments: number;
    pendingPayments: number;
    rejectedPayments: number;
    pendingEtb: number;
    avgOrderEtb: number;
    totalUsers: number;
    paidActiveUsers: number;
    paidEverUsers: number;
    expiringIn7DaysUsers: number;
    expiredPaidUsers: number;
    freeUsers: number;
    stoppedAtFreeLimitUsers: number;
    conversionRatePct: number;
    freeLimitConversionPct: number;
    totalReferralEarningsEtb: number;
    pendingWithdrawalsEtb: number;
    paidWithdrawalsEtb: number;
  };
  dailyRevenue: ChartPoint[];
  monthlyRevenue: ChartPoint[];
  streamSplit: {
    naturalScience: { users: number; payments: number; revenueEtb: number; pct: number };
    socialScience: { users: number; payments: number; revenueEtb: number; pct: number };
    both: { users: number; payments: number; revenueEtb: number; pct: number };
  };
  paymentMethodSplit: {
    telebirr: { count: number; revenueEtb: number };
    cbe: { count: number; revenueEtb: number };
  };
  planSplit: { planCode: string; label: string; count: number; revenueEtb: number }[];
  funnel: {
    totalUsers: number;
    activeLearners: number;
    hitFreeLimit: number;
    requestedPayment: number;
    paidUsers: number;
  };
  expiringSoon: {
    userId: string;
    displayName: string;
    username: string | null;
    telegramId: string;
    planName: string;
    stream: string;
    expiresAt: string;
    daysLeft: number;
  }[];
  topReferrers: {
    userId: string;
    displayName: string;
    username: string | null;
    telegramId: string;
    invitedCount: number;
    paidReferralsCount: number;
    totalEarnedEtb: number;
  }[];
};

function formatEtb(value: number) {
  return `ETB ${Math.round(value).toLocaleString()}`;
}

function RevenueBarChart({
  data,
  color,
  height = 170,
  emptyLabel,
}: {
  data: ChartPoint[];
  color: string;
  height?: number;
  emptyLabel: string;
}) {
  const maxVal = Math.max(...data.map((d) => d.revenueEtb), 0);
  if (maxVal === 0) {
    return <p className="admin-empty-box">{emptyLabel}</p>;
  }

  const width = 620;
  const padTop = 24;
  const padBottom = 34;
  const padX = 12;
  const chartH = height - padTop - padBottom;
  const innerW = width - padX * 2;
  const slotW = innerW / Math.max(1, data.length);
  const barW = Math.min(44, Math.max(12, slotW * 0.62));
  const showEvery = data.length > 8 ? 2 : 1;

  return (
    <div className="ana-chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="ana-chart-svg"
        role="img"
        aria-label="Revenue bar chart"
      >
        {[0, 0.5, 1].map((frac) => {
          const y = padTop + chartH * (1 - frac);
          return (
            <line
              key={frac}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              stroke="var(--line)"
              strokeDasharray={frac === 0 ? undefined : "4 4"}
              strokeWidth={1}
            />
          );
        })}

        {data.map((point, idx) => {
          const barH = point.revenueEtb > 0 ? Math.max(4, (point.revenueEtb / maxVal) * chartH) : 0;
          const x = padX + idx * slotW + (slotW - barW) / 2;
          const y = padTop + chartH - barH;
          const labelX = padX + idx * slotW + slotW / 2;
          return (
            <g key={point.date ?? point.monthKey ?? point.label}>
              <title>{`${point.label}: ${formatEtb(point.revenueEtb)} (${point.count} payment${point.count === 1 ? "" : "s"})`}</title>
              {barH > 0 ? (
                <rect x={x} y={y} width={barW} height={barH} rx={6} fill={color} />
              ) : (
                <rect x={x} y={padTop + chartH - 2} width={barW} height={2} rx={1} fill="var(--line)" />
              )}
              {point.revenueEtb > 0 && (data.length <= 8 || point.revenueEtb === maxVal) ? (
                <text
                  x={labelX}
                  y={Math.max(12, y - 6)}
                  textAnchor="middle"
                  className="ana-bar-value"
                >
                  {Math.round(point.revenueEtb).toLocaleString()}
                </text>
              ) : null}
              {idx % showEvery === 0 || idx === data.length - 1 ? (
                <text x={labelX} y={height - 10} textAnchor="middle" className="ana-bar-label">
                  {point.label}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function AdminAnalyticsPanel() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [chartView, setChartView] = useState<"daily" | "monthly">("daily");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/analytics", { cache: "no-store" });
      const body = (await res.json()) as AnalyticsData & { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Analytics could not be loaded.");
      setData(body);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analytics could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void fetch("/api/admin/analytics", { cache: "no-store" })
      .then(async (res) => {
        const body = (await res.json()) as AnalyticsData & { error?: string };
        if (!res.ok) throw new Error(body.error ?? "Analytics could not be loaded.");
        return body;
      })
      .then((body) => {
        if (!active) return;
        setData(body);
        setError(null);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Analytics could not be loaded.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading && !data) return <section className="admin-panel"><LoadingState label="Calculating revenue & conversion analytics…" /></section>;
  if (error && !data) return <section className="admin-panel"><ErrorState message={error} /></section>;
  if (!data) return null;

  const { summary, streamSplit, paymentMethodSplit, planSplit, funnel, expiringSoon, topReferrers } = data;
  const methodTotal = paymentMethodSplit.telebirr.revenueEtb + paymentMethodSplit.cbe.revenueEtb;
  const telebirrPct = methodTotal > 0 ? Math.round((paymentMethodSplit.telebirr.revenueEtb / methodTotal) * 100) : 0;
  const cbePct = methodTotal > 0 ? 100 - telebirrPct : 0;
  const funnelMax = Math.max(1, funnel.totalUsers);

  const funnelSteps = [
    { label: "Total registered students", count: funnel.totalUsers, color: "#64748b" },
    { label: "Active learners (started practice)", count: funnel.activeLearners, color: "#2563eb" },
    { label: `Reached Q${data.freeQuestionLimit} free limit / paywall`, count: funnel.hitFreeLimit, color: "#d97706" },
    { label: "Submitted payment request", count: funnel.requestedPayment, color: "#7c3aed" },
    { label: "Converted to paid subscriber", count: funnel.paidUsers, color: "#15803d" },
  ];

  return (
    <section className="admin-panel ana-panel" aria-labelledby="analytics-title">
      <div className="admin-panel-heading">
        <div>
          <p className="eyebrow">REVENUE &amp; CONVERSION</p>
          <h2 id="analytics-title">Analytics dashboard</h2>
        </div>
        <button type="button" className="admin-action" onClick={() => void load()} disabled={loading}>
          {loading ? "Refreshing…" : "↻ Refresh"}
        </button>
      </div>
      <p className="admin-panel-copy">
        Live ETB revenue, Natural vs Social Science split, free-to-paid conversion (Q{data.freeQuestionLimit} limit), expiring subscriptions, and top referrers.
      </p>

      {/* Primary KPI Grid */}
      <div className="ana-kpi-grid">
        <article className="ana-kpi-card is-blue">
          <span>Total revenue</span>
          <strong>{formatEtb(summary.totalRevenueEtb)}</strong>
          <small>{summary.totalApprovedPayments} approved · avg {formatEtb(summary.avgOrderEtb)}</small>
        </article>
        <article className="ana-kpi-card">
          <span>This month</span>
          <strong>{formatEtb(summary.monthRevenueEtb)}</strong>
          <small>Last 30d: {formatEtb(summary.last30DaysRevenueEtb)}</small>
        </article>
        <article className="ana-kpi-card is-green">
          <span>Conversion rate</span>
          <strong>{summary.conversionRatePct}%</strong>
          <small>{summary.paidEverUsers} of {summary.totalUsers} students paid</small>
        </article>
        <article className="ana-kpi-card is-amber">
          <span>Stopped at Q{data.freeQuestionLimit}</span>
          <strong>{summary.stoppedAtFreeLimitUsers}</strong>
          <small>Unpaid after hitting limit · {summary.freeLimitConversionPct}% converted</small>
        </article>
        <article className="ana-kpi-card">
          <span>Active vs Expiring (7d)</span>
          <strong>{summary.paidActiveUsers} / {summary.expiringIn7DaysUsers}</strong>
          <small>{summary.expiredPaidUsers} expired · {summary.freeUsers} free</small>
        </article>
        <article className="ana-kpi-card">
          <span>Referral earnings</span>
          <strong>{formatEtb(summary.totalReferralEarningsEtb)}</strong>
          <small>{formatEtb(summary.pendingWithdrawalsEtb)} pending payout</small>
        </article>
      </div>

      {/* Revenue Chart */}
      <div className="ana-card">
        <div className="ana-card-head">
          <div>
            <h3>{chartView === "daily" ? "Daily ETB revenue (last 14 days)" : "Monthly ETB revenue (last 6 months)"}</h3>
            <small className="admin-muted">
              Pending review: {summary.pendingPayments} ({formatEtb(summary.pendingEtb)}) · Rejected: {summary.rejectedPayments}
            </small>
          </div>
          <div className="admin-target-modes">
            <button
              type="button"
              className={`admin-mode-pill${chartView === "daily" ? " active" : ""}`}
              onClick={() => setChartView("daily")}
            >
              Daily
            </button>
            <button
              type="button"
              className={`admin-mode-pill${chartView === "monthly" ? " active" : ""}`}
              onClick={() => setChartView("monthly")}
            >
              Monthly
            </button>
          </div>
        </div>
        <RevenueBarChart
          data={chartView === "daily" ? data.dailyRevenue : data.monthlyRevenue}
          color={chartView === "daily" ? "#1565c0" : "#0f766e"}
          emptyLabel="No approved payments recorded in this period yet."
        />
      </div>

      {/* Stream Split & Payment Methods */}
      <div className="ana-two-col">
        <div className="ana-card">
          <div className="ana-card-head">
            <h3>Natural vs Social Science split</h3>
          </div>
          <div className="ana-split-bar" aria-label="Revenue split by stream">
            <span
              style={{ width: `${streamSplit.naturalScience.pct}%`, background: "#1565c0" }}
              title={`Natural Science: ${streamSplit.naturalScience.pct}%`}
            />
            <span
              style={{ width: `${streamSplit.socialScience.pct}%`, background: "#0f766e" }}
              title={`Social Science: ${streamSplit.socialScience.pct}%`}
            />
            <span
              style={{ width: `${streamSplit.both.pct}%`, background: "#7c3aed" }}
              title={`Both Streams: ${streamSplit.both.pct}%`}
            />
          </div>
          <div className="ana-legend-list">
            <div className="ana-legend-row">
              <span><i style={{ background: "#1565c0" }} /> Natural Science</span>
              <strong>{formatEtb(streamSplit.naturalScience.revenueEtb)} ({streamSplit.naturalScience.pct}%)</strong>
              <small>{streamSplit.naturalScience.users} students · {streamSplit.naturalScience.payments} payments</small>
            </div>
            <div className="ana-legend-row">
              <span><i style={{ background: "#0f766e" }} /> Social Science</span>
              <strong>{formatEtb(streamSplit.socialScience.revenueEtb)} ({streamSplit.socialScience.pct}%)</strong>
              <small>{streamSplit.socialScience.users} students · {streamSplit.socialScience.payments} payments</small>
            </div>
            <div className="ana-legend-row">
              <span><i style={{ background: "#7c3aed" }} /> Both Streams</span>
              <strong>{formatEtb(streamSplit.both.revenueEtb)} ({streamSplit.both.pct}%)</strong>
              <small>{streamSplit.both.users} students · {streamSplit.both.payments} payments</small>
            </div>
          </div>
        </div>

        <div className="ana-card">
          <div className="ana-card-head">
            <h3>Payment methods &amp; plans</h3>
          </div>
          <div className="ana-split-bar" aria-label="Revenue split by payment method">
            <span style={{ width: `${telebirrPct}%`, background: "#0284c7" }} title={`Telebirr: ${telebirrPct}%`} />
            <span style={{ width: `${cbePct}%`, background: "#7e22ce" }} title={`CBE: ${cbePct}%`} />
          </div>
          <div className="ana-legend-list">
            <div className="ana-legend-row">
              <span><i style={{ background: "#0284c7" }} /> Telebirr</span>
              <strong>{formatEtb(paymentMethodSplit.telebirr.revenueEtb)} ({telebirrPct}%)</strong>
              <small>{paymentMethodSplit.telebirr.count} approved</small>
            </div>
            <div className="ana-legend-row">
              <span><i style={{ background: "#7e22ce" }} /> CBE</span>
              <strong>{formatEtb(paymentMethodSplit.cbe.revenueEtb)} ({cbePct}%)</strong>
              <small>{paymentMethodSplit.cbe.count} approved</small>
            </div>
          </div>
          {planSplit.length > 0 ? (
            <div className="ana-plan-pills">
              {planSplit.map((p) => (
                <div className="ana-plan-chip" key={p.planCode}>
                  <span>{p.label}</span>
                  <strong>{p.count} · {formatEtb(p.revenueEtb)}</strong>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {/* Conversion Funnel */}
      <div className="ana-card">
        <div className="ana-card-head">
          <h3>Free-to-paid conversion funnel</h3>
          <small className="admin-muted">Tracked from attempts, answered questions &amp; payment requests</small>
        </div>
        <div className="ana-funnel">
          {funnelSteps.map((step) => {
            const pct = Math.round((step.count / funnelMax) * 100);
            return (
              <div className="ana-funnel-row" key={step.label}>
                <div className="ana-funnel-meta">
                  <span>{step.label}</span>
                  <strong>{step.count} ({pct}%)</strong>
                </div>
                <div className="ana-funnel-track">
                  <div className="ana-funnel-fill" style={{ width: `${Math.max(step.count > 0 ? 2 : 0, pct)}%`, background: step.color }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Expiring Soon + Top Referrers */}
      <div className="ana-two-col">
        <div className="ana-card">
          <div className="ana-card-head">
            <h3>Expiring in next 7 days</h3>
            <span className="admin-status is-free-pill">{expiringSoon.length}</span>
          </div>
          {expiringSoon.length > 0 ? (
            <div className="ana-mini-list">
              {expiringSoon.map((u) => (
                <div className="ana-mini-row" key={u.userId}>
                  <div>
                    <strong>{u.displayName}</strong>
                    <small>
                      {u.username ? `@${u.username}` : `ID ${u.telegramId}`} · {getStreamLabel(u.stream as AcademicStream)} ({u.planName})
                    </small>
                  </div>
                  <span className={`admin-status ${u.daysLeft <= 2 ? "suspended" : "pending"}`}>
                    {u.daysLeft}d left
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="admin-empty-box">No active subscriptions expiring within 7 days.</p>
          )}
        </div>

        <div className="ana-card">
          <div className="ana-card-head">
            <h3>Top referral partners</h3>
            <span className="admin-status is-free-pill">Top {topReferrers.length}</span>
          </div>
          {topReferrers.length > 0 ? (
            <div className="ana-mini-list">
              {topReferrers.map((r, idx) => (
                <div className="ana-mini-row" key={r.userId}>
                  <div>
                    <strong>
                      #{idx + 1} {r.displayName}
                    </strong>
                    <small>
                      {r.username ? `@${r.username}` : `ID ${r.telegramId}`} · {r.invitedCount} invited · {r.paidReferralsCount} paid
                    </small>
                  </div>
                  <span className="admin-status active">{formatEtb(r.totalEarnedEtb)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="admin-empty-box">No referral activity recorded yet.</p>
          )}
        </div>
      </div>
    </section>
  );
}
