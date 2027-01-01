"use client";

import { useEffect, useState } from "react";
import { getStreamLabel, STREAM_OPTIONS } from "@/lib/streams";
import type { AcademicStream } from "@/lib/supabase/database.types";
import { SUBSCRIPTION_PLANS, type PlanCode, type SubscriptionPlan } from "@/lib/subscriptions";

export type SubscriptionRequestRow = {
  id: string;
  user_id: string;
  student_name: string;
  student_username: string | null;
  student_telegram_id: string | null;
  course_name: string | null;
  stream: AcademicStream;
  plan_code: PlanCode;
  plan_name: string;
  amount_etb: number;
  duration_days: number;
  payment_method: "telebirr" | "cbe";
  transaction_reference: string;
  status: "pending" | "approved" | "rejected";
  expires_at: string | null;
  created_at: string;
  receipt_number: string | null;
  audit_events: { eventType: string; createdAt: string }[];
};

function toDateInputValue(iso: string | null): string {
  if (!iso) {
    const d = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  }
  return iso.slice(0, 10);
}

export function AdminPaymentsPanel({
  onAccessChanged,
  onPendingCountChange,
}: {
  onAccessChanged: () => void;
  onPendingCountChange?: (count: number) => void;
}) {
  const [requests, setRequests] = useState<SubscriptionRequestRow[]>([]);
  const [tableReady, setTableReady] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [filter, setFilter] = useState<"all" | "pending" | "approved" | "rejected">("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editPlan, setEditPlan] = useState<PlanCode>("monthly");
  const [editStream, setEditStream] = useState<AcademicStream>("social-science");
  const [editExpiry, setEditExpiry] = useState<string>("");

  // Editable subscription plan prices
  const [plans, setPlans] = useState<SubscriptionPlan[]>([...SUBSCRIPTION_PLANS]);
  const [savingPlanCode, setSavingPlanCode] = useState<PlanCode | null>(null);
  const [planNotice, setPlanNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function loadRequests() {
    try {
      const res = await fetch("/api/admin/subscriptions", { cache: "no-store" });
      if (!res.ok) return;
      const body = (await res.json()) as { requests?: SubscriptionRequestRow[]; tableReady?: boolean };
      const list = body.requests ?? [];
      setTableReady(body.tableReady !== false);
      setRequests(list);
      onPendingCountChange?.(list.filter((r) => r.status === "pending").length);
    } catch {
      // ignore transient error
    }
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/subscriptions/plans", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ plans?: SubscriptionPlan[] }>) : null))
      .then((body) => {
        if (active && body?.plans?.length) setPlans(body.plans);
      })
      .catch(() => undefined);
    void fetch("/api/admin/subscriptions", { cache: "no-store" })
      .then((res) =>
        res.ok
          ? (res.json() as Promise<{ requests?: SubscriptionRequestRow[]; tableReady?: boolean }>)
          : null,
      )
      .then((body) => {
        if (!active || !body) return;
        const list = body.requests ?? [];
        setTableReady(body.tableReady !== false);
        setRequests(list);
        onPendingCountChange?.(list.filter((r) => r.status === "pending").length);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [onPendingCountChange]);

  async function runAction(id: string, action: "approve" | "reject" | "revoke") {
    setBusyId(id);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/subscriptions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const body = (await res.json()) as { error?: string; request?: { expires_at?: string | null } };
      if (!res.ok) throw new Error(body.error ?? `Could not ${action} request.`);
      setEditingId(null);
      setNotice({
        kind: "ok",
        text:
          action === "approve"
            ? `Approved! Full access active until ${
                body.request?.expires_at ? new Date(body.request.expires_at).toLocaleDateString() : "expiry"
              }.`
            : action === "revoke"
              ? "Access revoked and student notified on Telegram."
              : "Payment request rejected.",
      });
      await loadRequests();
      onAccessChanged();
    } catch (caught) {
      setNotice({
        kind: "error",
        text: caught instanceof Error ? caught.message : "Action failed.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function saveEdit(id: string) {
    setBusyId(id);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/subscriptions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update",
          planCode: editPlan,
          stream: editStream,
          expiresAt: editExpiry,
        }),
      });
      const body = (await res.json()) as { error?: string; request?: { expires_at?: string | null; plan_name?: string } };
      if (!res.ok) throw new Error(body.error ?? "Could not update access.");
      setEditingId(null);
      setNotice({
        kind: "ok",
        text: `Updated to ${body.request?.plan_name ?? editPlan} (until ${
          body.request?.expires_at ? new Date(body.request.expires_at).toLocaleDateString() : editExpiry
        }).`,
      });
      await loadRequests();
      onAccessChanged();
    } catch (caught) {
      setNotice({
        kind: "error",
        text: caught instanceof Error ? caught.message : "Could not update access.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleSavePlanPrice(plan: SubscriptionPlan) {
    setSavingPlanCode(plan.code);
    setPlanNotice(null);
    try {
      const res = await fetch(`/api/admin/plans/${plan.code}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountEtb: plan.amountEtb,
          durationDays: plan.durationDays,
        }),
      });
      const body = (await res.json()) as { error?: string; plan?: SubscriptionPlan };
      if (!res.ok) throw new Error(body.error ?? "Could not update plan price.");
      if (body.plan) {
        setPlans((current) => current.map((p) => (p.code === body.plan!.code ? body.plan! : p)));
      }
      setPlanNotice({
        kind: "ok",
        text: `Updated ${plan.name} plan to ETB ${plan.amountEtb} (${plan.durationDays} days).`,
      });
    } catch (caught) {
      setPlanNotice({
        kind: "error",
        text: caught instanceof Error ? caught.message : "Could not update plan price.",
      });
    } finally {
      setSavingPlanCode(null);
    }
  }

  const pendingCount = requests.filter((r) => r.status === "pending").length;
  const approvedCount = requests.filter((r) => r.status === "approved").length;
  const rejectedCount = requests.filter((r) => r.status === "rejected").length;
  const filtered = filter === "all" ? requests : requests.filter((r) => r.status === filter);

  return (
    <section className="admin-panel" aria-labelledby="payments-title">
      <div className="admin-panel-heading">
        <div>
          <p className="eyebrow">PAYMENTS &amp; SUBSCRIPTIONS</p>
          <h2 id="payments-title">
            Payment approvals{" "}
            {pendingCount > 0 ? <span className="admin-pending-badge">{pendingCount} pending</span> : null}
          </h2>
        </div>
        <button type="button" className="admin-action" onClick={() => void loadRequests()}>
          ↻ Refresh
        </button>
      </div>

      {!tableReady ? (
        <div className="admin-warning" role="alert">
          <strong>Migration pending:</strong> Push <code>202612290003_subscription_requests.sql</code> to enable payment approvals.
        </div>
      ) : null}

      <p className="admin-panel-copy">
        Approve Telebirr (<code>251 921843172</code>) or CBE (<code>1000279474493</code>) payments, edit active expiry dates, or revoke access anytime.
      </p>

      {/* Editable Subscription Plan Prices */}
      <div className="admin-price-editor">
        <div className="admin-price-editor-head">
          <strong>Subscription plan prices (ETB)</strong>
          <small className="admin-muted">Changes appear immediately on the student Subscribe page.</small>
        </div>
        <div className="admin-price-grid">
          {plans.map((plan) => (
            <div className="admin-price-row" key={plan.code}>
              <strong>{plan.name}</strong>
              <label className="admin-price-input">
                <span>ETB</span>
                <input
                  type="number"
                  min={1}
                  max={100000}
                  value={plan.amountEtb}
                  onChange={(e) => {
                    const val = Number.parseInt(e.target.value, 10);
                    setPlans((curr) =>
                      curr.map((p) => (p.code === plan.code ? { ...p, amountEtb: Number.isFinite(val) ? val : 0 } : p)),
                    );
                  }}
                />
              </label>
              <label className="admin-price-input">
                <span>Days</span>
                <input
                  type="number"
                  min={1}
                  max={1825}
                  value={plan.durationDays}
                  onChange={(e) => {
                    const val = Number.parseInt(e.target.value, 10);
                    setPlans((curr) =>
                      curr.map((p) =>
                        p.code === plan.code ? { ...p, durationDays: Number.isFinite(val) ? val : 0 } : p,
                      ),
                    );
                  }}
                />
              </label>
              <button
                type="button"
                className="admin-action admin-action-approve"
                disabled={savingPlanCode === plan.code}
                onClick={() => void handleSavePlanPrice(plan)}
              >
                {savingPlanCode === plan.code ? "…" : "Save"}
              </button>
            </div>
          ))}
        </div>
        {planNotice ? (
          <p className={`admin-notice${planNotice.kind === "error" ? " is-error" : ""}`} role="status">
            {planNotice.text}
          </p>
        ) : null}
      </div>

      <div className="admin-target-modes" role="tablist" aria-label="Filter payment requests">
        {(
          [
            { key: "all", label: `All (${requests.length})` },
            { key: "pending", label: `Pending (${pendingCount})` },
            { key: "approved", label: `Approved (${approvedCount})` },
            { key: "rejected", label: `Rejected (${rejectedCount})` },
          ] as const
        ).map((tab) => (
          <button
            type="button"
            role="tab"
            aria-selected={filter === tab.key}
            key={tab.key}
            className={`admin-mode-pill${filter === tab.key ? " active" : ""}`}
            onClick={() => setFilter(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {notice ? (
        <p className={`admin-notice${notice.kind === "error" ? " is-error" : ""}`} role="status">
          {notice.text}
        </p>
      ) : null}

      {filtered.length > 0 ? (
        <div className="admin-card-list">
          {filtered.map((req) => {
            const isEditing = editingId === req.id;
            const isBusy = busyId === req.id;
            return (
              <article className={`admin-item-card status-${req.status}`} key={req.id}>
                <div className="admin-item-head">
                  <div>
                    <strong>{req.student_name}</strong>
                    <small>
                      {req.student_username ? `@${req.student_username}` : "No username"} · ID{" "}
                      <code>{req.student_telegram_id ?? "—"}</code>
                    </small>
                  </div>
                  <span className={`admin-status ${req.status === "approved" ? "active" : req.status === "rejected" ? "suspended" : "pending"}`}>
                    {req.status}
                  </span>
                </div>

                <div className="admin-item-meta">
                  <div>
                    <span>Plan / Stream</span>
                    <strong>
                      {req.plan_name} · {getStreamLabel(req.stream ?? "both")} · ETB {req.amount_etb}
                    </strong>
                  </div>
                  <div>
                    <span>Method / Ref</span>
                    <strong>
                      {req.payment_method.toUpperCase()} · <code>{req.transaction_reference}</code>
                    </strong>
                  </div>
                  <div>
                    <span>Expires</span>
                    <strong>
                      {req.expires_at ? new Date(req.expires_at).toLocaleDateString() : "—"}
                    </strong>
                  </div>
                  <div>
                    <span>Requested</span>
                    <strong>{new Date(req.created_at).toLocaleDateString()}</strong>
                  </div>
                  {req.receipt_number ? (
                    <div>
                      <span>Receipt</span>
                      <strong><code>{req.receipt_number}</code></strong>
                    </div>
                  ) : null}
                </div>

                {req.audit_events.length ? (
                  <details className="admin-audit-history">
                    <summary>Audit history ({req.audit_events.length})</summary>
                    <ul>
                      {req.audit_events.map((event, index) => (
                        <li key={`${event.eventType}-${event.createdAt}-${index}`}>
                          {event.eventType.replaceAll("_", " ")} · {new Date(event.createdAt).toLocaleString()}
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}

                {isEditing ? (
                  <div className="admin-edit-box">
                    <label className="admin-field">
                      <span>Plan</span>
                      <select
                        value={editPlan}
                        onChange={(e) => {
                          const nextCode = e.target.value as PlanCode;
                          setEditPlan(nextCode);
                          const planObj = SUBSCRIPTION_PLANS.find((p) => p.code === nextCode);
                          if (planObj) {
                            setEditExpiry(
                              new Date(Date.now() + planObj.durationDays * 24 * 60 * 60 * 1000)
                                .toISOString()
                                .slice(0, 10),
                            );
                          }
                        }}
                      >
                        {SUBSCRIPTION_PLANS.map((p) => (
                          <option key={p.code} value={p.code}>
                            {p.name} (ETB {p.amountEtb})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="admin-field">
                      <span>Stream</span>
                      <select
                        value={editStream}
                        onChange={(e) => setEditStream(e.target.value as AcademicStream)}
                      >
                        {STREAM_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="admin-field">
                      <span>Access expiry date</span>
                      <input
                        type="date"
                        value={editExpiry}
                        onChange={(e) => setEditExpiry(e.target.value)}
                      />
                    </label>
                    <div className="admin-row-actions">
                      <button
                        type="button"
                        className="admin-action admin-action-approve"
                        disabled={isBusy}
                        onClick={() => void saveEdit(req.id)}
                      >
                        {isBusy ? "Saving…" : "Save changes"}
                      </button>
                      <button
                        type="button"
                        className="admin-action"
                        disabled={isBusy}
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="admin-item-actions">
                    {req.status === "pending" ? (
                      <>
                        <button
                          type="button"
                          className="admin-action admin-action-approve"
                          disabled={isBusy}
                          onClick={() => void runAction(req.id, "approve")}
                        >
                          {isBusy ? "…" : "✓ Approve"}
                        </button>
                        <button
                          type="button"
                          className="admin-action admin-action-danger"
                          disabled={isBusy}
                          onClick={() => void runAction(req.id, "reject")}
                        >
                          ✕ Reject
                        </button>
                      </>
                    ) : null}

                    {req.status === "approved" ? (
                      <>
                        <button
                          type="button"
                          className="admin-action"
                          disabled={isBusy}
                          onClick={() => {
                            setEditingId(req.id);
                            setEditPlan(req.plan_code);
                            setEditStream(req.stream ?? "both");
                            setEditExpiry(toDateInputValue(req.expires_at));
                          }}
                        >
                          ✎ Edit access
                        </button>
                        <button
                          type="button"
                          className="admin-action admin-action-danger"
                          disabled={isBusy}
                          onClick={() => void runAction(req.id, "revoke")}
                        >
                          Revoke
                        </button>
                      </>
                    ) : null}

                    {req.status === "rejected" ? (
                      <button
                        type="button"
                        className="admin-action admin-action-approve"
                        disabled={isBusy}
                        onClick={() => void runAction(req.id, "approve")}
                      >
                        {isBusy ? "…" : "Restore access"}
                      </button>
                    ) : null}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <p className="admin-empty-box">No payment requests in this view yet.</p>
      )}
    </section>
  );
}

export function AdminGrantAccessControl({
  userId,
  activePlan,
  activeStream,
  accessExpiresAt,
  onUpdated,
}: {
  userId: string;
  activePlan: string | null;
  activeStream?: AcademicStream | null;
  accessExpiresAt: string | null;
  onUpdated: (msg: string, kind?: "ok" | "error") => void;
}) {
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [planCode, setPlanCode] = useState<PlanCode>("monthly");
  const [stream, setStream] = useState<AcademicStream>(activeStream ?? "social-science");
  const [expiryDate, setExpiryDate] = useState<string>(toDateInputValue(accessExpiresAt));
  const [busy, setBusy] = useState(false);

  async function grant() {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}/access`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planCode, stream }),
      });
      const body = (await res.json()) as { error?: string; granted?: { plan_name: string; expires_at: string } };
      if (!res.ok) throw new Error(body.error ?? "Could not grant access.");
      onUpdated(
        `Granted ${body.granted?.plan_name ?? planCode} full access until ${
          body.granted?.expires_at ? new Date(body.granted.expires_at).toLocaleDateString() : "expiry"
        }.`,
        "ok",
      );
    } catch (caught) {
      onUpdated(caught instanceof Error ? caught.message : "Could not grant access.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit() {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}/access`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set", planCode, stream, expiresAt: expiryDate }),
      });
      const body = (await res.json()) as { error?: string; updated?: { plan_name: string; expires_at: string } };
      if (!res.ok) throw new Error(body.error ?? "Could not update access.");
      setMode("view");
      onUpdated(
        `Updated access to ${body.updated?.plan_name ?? planCode} until ${
          body.updated?.expires_at ? new Date(body.updated.expires_at).toLocaleDateString() : expiryDate
        }.`,
        "ok",
      );
    } catch (caught) {
      onUpdated(caught instanceof Error ? caught.message : "Could not update access.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}/access`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revoke" }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Could not revoke access.");
      setMode("view");
      onUpdated("Revoked student full access.", "ok");
    } catch (caught) {
      onUpdated(caught instanceof Error ? caught.message : "Could not revoke access.", "error");
    } finally {
      setBusy(false);
    }
  }

  if (mode === "edit") {
    return (
      <div className="admin-edit-box is-compact">
        <label className="admin-field">
          <span>Plan</span>
          <select
            value={planCode}
            disabled={busy}
            onChange={(e) => {
              const nextCode = e.target.value as PlanCode;
              setPlanCode(nextCode);
              const found = SUBSCRIPTION_PLANS.find((p) => p.code === nextCode);
              if (found) {
                setExpiryDate(
                  new Date(Date.now() + found.durationDays * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
                );
              }
            }}
          >
            {SUBSCRIPTION_PLANS.map((p) => (
              <option key={p.code} value={p.code}>{p.name}</option>
            ))}
          </select>
        </label>
        <label className="admin-field">
          <span>Stream</span>
          <select
            value={stream}
            disabled={busy}
            onChange={(e) => setStream(e.target.value as AcademicStream)}
          >
            {STREAM_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </label>
        <label className="admin-field">
          <span>Expiry date</span>
          <input
            type="date"
            value={expiryDate}
            disabled={busy}
            onChange={(e) => setExpiryDate(e.target.value)}
          />
        </label>
        <div className="admin-row-actions">
          <button type="button" className="admin-action admin-action-approve" disabled={busy} onClick={() => void saveEdit()}>
            {busy ? "Saving…" : "Save"}
          </button>
          <button type="button" className="admin-action" disabled={busy} onClick={() => setMode("view")}>
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-access-cell">
      <div className="admin-row-actions">
        <select
          className="admin-inline-select"
          value={stream}
          disabled={busy}
          aria-label="Stream to grant"
          onChange={(e) => setStream(e.target.value as AcademicStream)}
        >
          {STREAM_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
        <select
          className="admin-inline-select"
          value={planCode}
          disabled={busy}
          aria-label="Plan to grant"
          onChange={(e) => setPlanCode(e.target.value as PlanCode)}
        >
          {SUBSCRIPTION_PLANS.map((p) => (
            <option key={p.code} value={p.code}>{p.name}</option>
          ))}
        </select>
        <button type="button" className="admin-action admin-action-approve" disabled={busy} onClick={() => void grant()}>
          {busy ? "…" : activePlan ? "+ Extend" : "Grant"}
        </button>
        {activePlan ? (
          <>
            <button
              type="button"
              className="admin-action"
              disabled={busy}
              onClick={() => {
                const matched = SUBSCRIPTION_PLANS.find((p) => p.name.toLowerCase() === activePlan.toLowerCase());
                setPlanCode(matched?.code ?? "monthly");
                setStream(activeStream ?? "both");
                setExpiryDate(toDateInputValue(accessExpiresAt));
                setMode("edit");
              }}
            >
              ✎ Edit
            </button>
            <button type="button" className="admin-action admin-action-danger" disabled={busy} onClick={() => void revoke()}>
              Revoke
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
