"use client";

import { useEffect, useState } from "react";
import { ErrorState, LoadingState } from "@/components/ui/states";

type AdminUser = {
  id: string;
  telegram_id: string;
  display_name: string | null;
  username: string | null;
  is_suspended: boolean;
  created_at: string;
};
type Subject = { id: string; name: string; slug: string };
type Exam = { id: string; name: string; year: number; month: number | null };
type DashboardData = { users: AdminUser[]; totalUsers: number; subjects: Subject[]; exams: Exam[]; totalQuestions: number };

const template = JSON.stringify({
  questions: [
    {
      subject_slug: "mathematics",
      exam_id: null,
      topic_id: null,
      question_text: "Replace with your question text",
      options: { A: "Option A", B: "Option B", C: "Option C", D: "Option D" },
      correct_answer: "A",
      explanation: null,
      image_url: null,
      difficulty: "medium",
      source: "Add the real source here",
      question_number: null,
    },
  ],
}, null, 2);

async function fetchDashboard(): Promise<DashboardData> {
  const response = await fetch("/api/admin/overview", { cache: "no-store" });
  const body = await response.json() as DashboardData & { error?: string };
  if (!response.ok) throw new Error(body.error ?? "Dashboard data could not be loaded.");
  return body;
}

export function AdminDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function loadDashboard() {
    try {
      setData(await fetchDashboard());
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Dashboard data could not be loaded.");
    }
  }

  useEffect(() => {
    let active = true;
    void fetchDashboard().then((body) => {
      if (active) setData(body);
    }).catch((caught: unknown) => {
      if (active) setError(caught instanceof Error ? caught.message : "Dashboard data could not be loaded.");
    });
    return () => { active = false; };
  }, []);

  async function importFile(file: File | undefined) {
    if (!file) return;
    setNotice(null);
    if (!file.name.toLowerCase().endsWith(".json")) {
      setNotice("Choose a .json file.");
      return;
    }
    if (file.size > 2_000_000) {
      setNotice("The JSON file must be 2 MB or smaller.");
      return;
    }

    setUploading(true);
    try {
      const response = await fetch("/api/admin/questions/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: await file.text(),
      });
      const body = await response.json() as { imported?: number; error?: string };
      if (!response.ok) throw new Error(body.error ?? "Questions could not be imported.");
      setNotice(`Imported ${body.imported ?? 0} question${body.imported === 1 ? "" : "s"}.`);
      await loadDashboard();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Questions could not be imported.");
    } finally {
      setUploading(false);
    }
  }

  async function setSuspended(user: AdminUser) {
    setBusyUserId(user.id);
    setNotice(null);
    try {
      const response = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_suspended: !user.is_suspended }),
      });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Student account could not be updated.");
      await loadDashboard();
      setNotice(user.is_suspended ? "Student account reactivated." : "Student account suspended.");
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Student account could not be updated.");
    } finally {
      setBusyUserId(null);
    }
  }

  if (!data && !error) return <div className="page-wrap"><LoadingState label="Loading admin dashboard…" /></div>;
  if (error && !data) return <div className="page-wrap"><PageHeader /><ErrorState message={error} /><p className="admin-help">Admin access uses the server-only <code>TELEGRAM_ADMIN_IDS</code> allowlist. Add your numeric Telegram ID to the environment, then redeploy.</p></div>;

  return (
    <div className="page-wrap admin-page">
      <PageHeader />
      <div className="admin-stats">
        <Stat label="Signed-in students" value={data?.totalUsers ?? 0} icon="♙" />
        <Stat label="Questions" value={data?.totalQuestions ?? 0} icon="✎" />
        <Stat label="Subjects" value={data?.subjects.length ?? 0} icon="▦" />
        <Stat label="Exams" value={data?.exams.length ?? 0} icon="▤" />
      </div>

      <section className="admin-panel" aria-labelledby="import-title">
        <div className="admin-panel-heading"><div><p className="eyebrow">CONTENT</p><h2 id="import-title">Upload question JSON</h2></div><a className="text-link" href={`data:application/json;charset=utf-8,${encodeURIComponent(template)}`} download="euee-question-template.json">Download template ↗</a></div>
        <p className="admin-panel-copy">Upload up to 500 questions at once. Subject slugs must match the existing catalog. Optional exam and topic values use their database UUIDs.</p>
        <div className="admin-template-reference"><strong>Available subjects</strong><span>{data?.subjects.map((subject) => `${subject.name} (${subject.slug})`).join(" · ") || "None"}</span></div>
        {data?.exams.length ? <div className="admin-template-reference"><strong>Exam IDs</strong><span>{data.exams.map((exam) => `${exam.name} ${exam.year}: ${exam.id}`).join(" · ")}</span></div> : null}
        <label className="admin-file-picker"><span aria-hidden="true">↑</span><span>{uploading ? "Importing questions…" : "Choose a JSON file"}<small>Maximum size: 2 MB</small></span><input type="file" accept="application/json,.json" disabled={uploading} onChange={(event) => { void importFile(event.target.files?.[0]); event.currentTarget.value = ""; }} /></label>
        {notice ? <p className="admin-notice" role="status">{notice}</p> : null}
      </section>

      <section className="admin-panel" aria-labelledby="users-title">
        <div className="admin-panel-heading"><div><p className="eyebrow">ACCOUNTS</p><h2 id="users-title">Signed-in students</h2></div><span className="admin-muted">Showing latest {data?.users.length ?? 0} of {data?.totalUsers ?? 0}</span></div>
        {data?.users.length ? (
          <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Student</th><th>Telegram ID</th><th>Joined</th><th>Status</th><th>Access</th></tr></thead><tbody>
            {data.users.map((user) => <tr key={user.id}><td><strong>{user.display_name || "Student"}</strong><small>{user.username ? `@${user.username}` : "No username"}</small></td><td>{user.telegram_id}</td><td>{new Date(user.created_at).toLocaleDateString()}</td><td><span className={`admin-status ${user.is_suspended ? "suspended" : "active"}`}>{user.is_suspended ? "Suspended" : "Active"}</span></td><td><button className="admin-action" type="button" disabled={busyUserId === user.id} onClick={() => void setSuspended(user)}>{busyUserId === user.id ? "Saving…" : user.is_suspended ? "Reactivate" : "Suspend"}</button></td></tr>)}
          </tbody></table></div>
        ) : <p className="admin-panel-copy">No signed-in students yet.</p>}
      </section>
      <div className="admin-footer"><span>JSON question import</span><span>Subject slugs: {data?.subjects.map((subject) => subject.slug).join(", ") || "none"}</span></div>
    </div>
  );
}

function PageHeader() {
  return <div className="page-intro admin-page-intro"><p className="eyebrow">EUEE PREP</p><h1>Admin dashboard</h1><p className="welcome-copy">Manage study content and student access.</p></div>;
}

function Stat({ label, value, icon }: { label: string; value: number; icon: string }) {
  return <article className="admin-stat"><span className="admin-stat-icon" aria-hidden="true">{icon}</span><div><strong>{value.toLocaleString()}</strong><small>{label}</small></div></article>;
}
