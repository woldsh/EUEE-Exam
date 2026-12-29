"use client";

import { useEffect, useState } from "react";
import { SUBSCRIPTION_PLANS, type PlanCode } from "@/lib/subscriptions";

type SubscriptionRequestRow = {
  id: string;
  user_id: string;
  student_name: string;
  student_username: string | null;
  student_telegram_id: string | null;
  course_name: string | null;
  plan_code: PlanCode;
  plan_name: string;
  amount_etb: number;
  duration_days: number;
  payment_method: "telebirr" | "cbe";
  transaction_reference: string;
  status: "pending" | "approved" | "rejected";
  expires_at: string | null;
  created_at: string;
};

export function AdminPaymentsPanel({ onAccessChanged }: { onAccessChanged: () => void }) {
  const [requests, setRequests] = useState<SubscriptionRequestRow[]>([]);
  const [tableReady, setTableReady] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "pending" | "approved" | "rejected">("all");

  async function loadRequests() {
    try {
      const res = await fetch("/api/admin/subscriptions", { cache: "no-store" });
      if (!res.ok) return;
      const body = (await res.json()) as { requests?: SubscriptionRequestRow[]; tableReady?: boolean };
      setTableReady(body.tableReady !== false);
      setRequests(body.requests ?? []);
    } catch {
      // ignore transient error
    }
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/admin/subscriptions", { cache: "no-store" })
      .then((res) =>
        res.ok
          ? (res.json() as Promise<{ requests?: SubscriptionRequestRow[]; tableReady?: boolean }>)
          : null,
      )
      .then((body) => {
        if (!active || !body) return;
        setTableReady(body.tableReady !== false);
        setRequests(body.requests ?? []);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  async function reviewRequest(id: string, action: "approve" | "reject") {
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
      setNotice(
        action === "approve"
          ? `Approved! Student full access active until ${
              body.request?.expires_at ? new Date(body.request.expires_at).toLocaleDateString() : "expiry"
            }.`
          : "Payment request rejected.",
      );
      await loadRequests();
      onAccessChanged();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Action failed.");
    } finally {
      setBusyId(null);
    }
  }

  const pendingCount = requests.filter((r) => r.status === "pending").length;
  const filtered = filter === "all" ? requests : requests.filter((r) => r.status === filter);

  return (
    <section className="admin-panel" aria-labelledby="payments-title">
      <div className="admin-panel-heading">
        <div>
          <p className="eyebrow">SUBSCRIPTIONS &amp; PAYMENTS</p>
          <h2 id="payments-title">
            Payment approvals {pendingCount > 0 ? <span className="admin-pending-badge">{pendingCount} pending</span> : null}
          </h2>
        </div>
        <button type="button" className="admin-action" onClick={() => void loadRequests()}>
          Refresh
        </button>
      </div>

      {!tableReady ? (
        <div className="admin-warning" role="alert">
          <strong>Migration pending:</strong> Run <code>npx supabase db push --remote</code> to enable the{" "}
          <code>subscription_requests</code> table for Telebirr/CBE payment approvals and full-access upgrades.
        </div>
      ) : null}

      <p className="admin-panel-copy">
        Verify student Telebirr (<code>251 921843172</code>) and CBE (<code>1000279474493</code>) transaction references. Approving unlocks <strong>all exams &amp; full questions</strong> (Monthly: ETB 100 / Quarterly: ETB 250 / Yearly: ETB 450).
      </p>

      <div className="admin-target-modes" role="tablist" aria-label="Filter payment requests">
        {(["all", "pending", "approved", "rejected"] as const).map((status) => (
          <button
            type="button"
            role="tab"
            aria-selected={filter === status}
            key={status}
            className={`admin-mode-pill${filter === status ? " active" : ""}`}
            onClick={() => setFilter(status)}
          >
            {status.charAt(0).toUpperCase() + status.slice(1)}
            {status === "pending" && pendingCount > 0 ? ` (${pendingCount})` : ""}
          </button>
        ))}
      </div>

      {notice ? <p className="admin-notice" role="status">{notice}</p> : null}

      {filtered.length > 0 ? (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Plan</th>
                <th>Method / Ref</th>
                <th>Status</th>
                <th>Expires</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((req) => (
                <tr key={req.id}>
                  <td>
                    <strong>{req.student_name}</strong>
                    <small>{req.student_username ? `@${req.student_username}` : req.student_telegram_id ?? ""}</small>
                  </td>
                  <td>
                    <strong>{req.plan_name}</strong>
                    <small>ETB {req.amount_etb}{req.course_name ? ` · ${req.course_name}` : ""}</small>
                  </td>
                  <td>
                    <strong>{req.payment_method.toUpperCase()}</strong>
                    <small><code>{req.transaction_reference}</code></small>
                  </td>
                  <td>
                    <span className={`admin-status ${req.status === "approved" ? "active" : req.status === "rejected" ? "suspended" : "pending"}`}>
                      {req.status}
                    </span>
                  </td>
                  <td>{req.expires_at ? new Date(req.expires_at).toLocaleDateString() : "—"}</td>
                  <td>
                    <div className="admin-row-actions">
                      {req.status !== "approved" ? (
                        <button
                          type="button"
                          className="admin-action admin-action-approve"
                          disabled={busyId === req.id}
                          onClick={() => void reviewRequest(req.id, "approve")}
                        >
                          {busyId === req.id ? "…" : "Approve"}
                        </button>
                      ) : null}
                      {req.status === "pending" ? (
                        <button
                          type="button"
                          className="admin-action admin-action-danger"
                          disabled={busyId === req.id}
                          onClick={() => void reviewRequest(req.id, "reject")}
                        >
                          Reject
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="admin-panel-copy">No payment requests in this view yet.</p>
      )}
    </section>
  );
}

export function AdminGrantAccessControl({
  userId,
  activePlan,
  accessExpiresAt,
  onUpdated,
}: {
  userId: string;
  activePlan: string | null;
  accessExpiresAt: string | null;
  onUpdated: (msg: string) => void;
}) {
  const [planCode, setPlanCode] = useState<PlanCode>("monthly");
  const [busy, setBusy] = useState(false);

  async function grant() {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}/access`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planCode }),
      });
      const body = (await res.json()) as { error?: string; granted?: { plan_name: string; expires_at: string } };
      if (!res.ok) throw new Error(body.error ?? "Could not grant access.");
      onUpdated(
        `Granted ${body.granted?.plan_name ?? planCode} full access until ${
          body.granted?.expires_at ? new Date(body.granted.expires_at).toLocaleDateString() : "expiry"
        }.`,
      );
    } catch (caught) {
      onUpdated(caught instanceof Error ? caught.message : "Could not grant access.");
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
      onUpdated("Revoked student full access.");
    } catch (caught) {
      onUpdated(caught instanceof Error ? caught.message : "Could not revoke access.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-access-cell">
      {activePlan && accessExpiresAt ? (
        <small className="admin-access-active">
          {activePlan} (until {new Date(accessExpiresAt).toLocaleDateString()})
        </small>
      ) : (
        <small className="admin-muted">Free (35 q)</small>
      )}
      <div className="admin-row-actions">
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
          {busy ? "…" : activePlan ? "Extend" : "Grant"}
        </button>
        {activePlan ? (
          <button type="button" className="admin-action admin-action-danger" disabled={busy} onClick={() => void revoke()}>
            Revoke
          </button>
        ) : null}
      </div>
    </div>
  );
}
