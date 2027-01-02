"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminAnalyticsPanel } from "@/components/admin/admin-analytics-panel";
import { AdminBackupPanel } from "@/components/admin/admin-backup-panel";
import { AdminBroadcastPanel } from "@/components/admin/admin-broadcast-panel";
import { AdminGrantAccessControl, AdminPaymentsPanel } from "@/components/admin/admin-payments-panel";
import { AdminGrowthPanel } from "@/components/admin/admin-growth-panel";
import { AdminQuestionsPanel } from "@/components/admin/admin-questions-panel";
import { MathContent } from "@/components/practice/math-content";
import { ErrorState, LoadingState } from "@/components/ui/states";
import {
  MAX_IMPORT_BYTES,
  parseAndNormalizeQuestions,
  type NormalizedImportQuestion,
} from "@/lib/questions/normalize-import";
import { getCourseCover } from "@/lib/course-images";
import { getStreamLabel, inferStreamFromSlug, slugifyCourseName, STREAM_OPTIONS } from "@/lib/streams";
import type { AcademicStream } from "@/lib/supabase/database.types";

type AdminTab = "analytics" | "payments" | "students" | "courses" | "questions" | "upload" | "broadcast" | "growth" | "backup";

type AdminUser = {
  id: string;
  telegram_id: string;
  display_name: string | null;
  username: string | null;
  is_suspended: boolean;
  created_at: string;
  active_plan?: string | null;
  active_stream?: AcademicStream | null;
  access_expires_at?: string | null;
};
type Subject = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  stream: AcademicStream;
  image_url?: string | null;
  questionCount: number;
};
type Exam = { id: string; name: string; year: number; month: number | null; duration_minutes?: number };
type DashboardData = {
  users: AdminUser[];
  totalUsers: number;
  subjects: Subject[];
  exams: Exam[];
  totalQuestions: number;
  streamColumnReady?: boolean;
};
type ImportPreview = {
  rawQuestions: unknown[];
  questions: NormalizedImportQuestion[];
  saved: boolean;
  savedSlug: string | null;
};
type ImportTargetMode = "from_json" | "existing" | "new";

function buildTemplate(subjectName: string) {
  return JSON.stringify(
    [
      {
        id: `${slugifyCourseName(subjectName) || "economics"}_2026_july_001`,
        question: "Replace with your question text",
        options: { A: "Option A", B: "Option B", C: "Option C", D: "Option D" },
        correctAnswer: "A",
        explanation: "Optional explanation shown after answering.",
        subject: subjectName || "Economics",
        topic: "Topic Name",
        year: 2026,
        month: "July",
        source: "ESSLCE 2026 July",
        difficulty: "medium",
        type: "question",
        image: null,
      },
    ],
    null,
    2,
  );
}

async function fetchDashboard(): Promise<DashboardData> {
  const response = await fetch("/api/admin/overview", { cache: "no-store" });
  const body = (await response.json()) as DashboardData & { error?: string };
  if (!response.ok) throw new Error(body.error ?? "Dashboard data could not be loaded.");
  return body;
}

export function AdminDashboard() {
  const [activeTab, setActiveTab] = useState<AdminTab>("payments");
  const [pendingPaymentsCount, setPendingPaymentsCount] = useState(0);

  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [busyCourseId, setBusyCourseId] = useState<string | null>(null);

  // Student search & filter & direct messaging
  const [studentQuery, setStudentQuery] = useState("");
  const [studentFilter, setStudentFilter] = useState<"all" | "full" | "free" | "suspended">("all");
  const [studentNotice, setStudentNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [messagingUserId, setMessagingUserId] = useState<string | null>(null);
  const [messageDraft, setMessageDraft] = useState("");
  const [sendingMessage, setSendingMessage] = useState(false);

  // Add course form state
  const [courseName, setCourseName] = useState("");
  const [courseSlug, setCourseSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [courseStream, setCourseStream] = useState<AcademicStream>("natural-science");
  const [courseDescription, setCourseDescription] = useState("");
  const [courseImageUrl, setCourseImageUrl] = useState("");
  const [imageDrafts, setImageDrafts] = useState<Record<string, string>>({});
  const [creatingCourse, setCreatingCourse] = useState(false);
  const [courseNotice, setCourseNotice] = useState<string | null>(null);

  // JSON question importer state
  const [targetMode, setTargetMode] = useState<ImportTargetMode>("from_json");
  const [selectedCourseSlug, setSelectedCourseSlug] = useState("");
  const [importNewCourseName, setImportNewCourseName] = useState("");
  const [importNewCourseStream, setImportNewCourseStream] = useState<AcademicStream>("social-science");
  const [examTitle, setExamTitle] = useState("");
  const [examTimerMinutes, setExamTimerMinutes] = useState("180");
  const [examTimerDrafts, setExamTimerDrafts] = useState<Record<string, string>>({});
  const [savingExamId, setSavingExamId] = useState<string | null>(null);
  const [examTimerNotice, setExamTimerNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [pastedJson, setPastedJson] = useState("");
  const [readingFile, setReadingFile] = useState(false);
  const [savingImport, setSavingImport] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [previewIndex, setPreviewIndex] = useState(0);

  const loadDashboard = useCallback(async () => {
    try {
      const next = await fetchDashboard();
      setData(next);
      setError(null);
      setSelectedCourseSlug((current) => {
        if (current && next.subjects.some((s) => s.slug === current)) return current;
        return next.subjects[0]?.slug ?? "";
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Dashboard data could not be loaded.");
    }
  }, []);

  useEffect(() => {
    let active = true;
    void fetchDashboard()
      .then((body) => {
        if (!active) return;
        setData(body);
        setSelectedCourseSlug((current) => {
          if (current && body.subjects.some((s) => s.slug === current)) return current;
          return body.subjects[0]?.slug ?? "";
        });
      })
      .catch((caught: unknown) => {
        if (active) setError(caught instanceof Error ? caught.message : "Dashboard data could not be loaded.");
      });
    void fetch("/api/admin/subscriptions", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ requests?: { status: string }[] }>) : null))
      .then((body) => {
        if (!active || !body?.requests) return;
        setPendingPaymentsCount(body.requests.filter((r) => r.status === "pending").length);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const filteredStudents = useMemo(() => {
    const list = data?.users ?? [];
    const q = studentQuery.trim().toLowerCase();
    return list.filter((u) => {
      if (studentFilter === "full" && !u.active_plan) return false;
      if (studentFilter === "free" && (u.active_plan || u.is_suspended)) return false;
      if (studentFilter === "suspended" && !u.is_suspended) return false;
      if (!q) return true;
      return `${u.display_name ?? ""} ${u.username ?? ""} ${u.telegram_id}`.toLowerCase().includes(q);
    });
  }, [data?.users, studentFilter, studentQuery]);

  async function handleCreateCourse(event: React.FormEvent) {
    event.preventDefault();
    setCourseNotice(null);
    const trimmedName = courseName.trim();
    if (!trimmedName) {
      setCourseNotice("Enter a course name.");
      return;
    }

    setCreatingCourse(true);
    try {
      const response = await fetch("/api/admin/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          slug: courseSlug.trim() || slugifyCourseName(trimmedName),
          stream: courseStream,
          description: courseDescription.trim() || null,
          imageUrl: courseImageUrl.trim() || null,
        }),
      });
      const body = (await response.json()) as {
        course?: Subject;
        announcement?: { notified: number; sent: number; failed: number };
        warning?: string;
        error?: string;
      };
      if (!response.ok) throw new Error(body.error ?? "Course could not be created.");
      setCourseName("");
      setCourseSlug("");
      setSlugTouched(false);
      setCourseDescription("");
      setCourseImageUrl("");
      setCourseNotice(
        [
          `Added course "${body.course?.name ?? trimmedName}" to ${getStreamLabel(courseStream)}.`,
          body.announcement
            ? `Notified ${body.announcement.notified} subscribed students via app history; Telegram sent ${body.announcement.sent}.`
            : null,
          body.warning,
        ].filter(Boolean).join(" "),
      );
      if (body.course?.slug) setSelectedCourseSlug(body.course.slug);
      await loadDashboard();
    } catch (caught) {
      setCourseNotice(caught instanceof Error ? caught.message : "Course could not be created.");
    } finally {
      setCreatingCourse(false);
    }
  }

  async function handleCourseStreamChange(course: Subject, nextStream: AcademicStream) {
    if (course.stream === nextStream) return;
    setBusyCourseId(course.id);
    setCourseNotice(null);
    try {
      const response = await fetch(`/api/admin/courses/${course.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stream: nextStream }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Course stream could not be updated.");
      setCourseNotice(`Moved "${course.name}" to ${getStreamLabel(nextStream)}.`);
      await loadDashboard();
    } catch (caught) {
      setCourseNotice(caught instanceof Error ? caught.message : "Course stream could not be updated.");
    } finally {
      setBusyCourseId(null);
    }
  }

  async function handleDeleteCourse(course: Subject) {
    setBusyCourseId(course.id);
    setCourseNotice(null);
    try {
      const response = await fetch(`/api/admin/courses/${course.id}`, { method: "DELETE" });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Course could not be deleted.");
      setCourseNotice(`Deleted course "${course.name}".`);
      await loadDashboard();
    } catch (caught) {
      setCourseNotice(caught instanceof Error ? caught.message : "Course could not be deleted.");
    } finally {
      setBusyCourseId(null);
    }
  }

  async function handleCourseImageSave(course: Subject) {
    const nextUrl = (imageDrafts[course.id] ?? course.image_url ?? "").trim();
    setBusyCourseId(course.id);
    setCourseNotice(null);
    try {
      const response = await fetch(`/api/admin/courses/${course.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl: nextUrl || null }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Course image could not be updated.");
      setCourseNotice(nextUrl ? `Updated cover image for "${course.name}".` : `Reset "${course.name}" to auto cover image.`);
      await loadDashboard();
    } catch (caught) {
      setCourseNotice(caught instanceof Error ? caught.message : "Course image could not be updated.");
    } finally {
      setBusyCourseId(null);
    }
  }

  function applyPreviewFromRaw(raw: string) {
    const parsed = parseAndNormalizeQuestions(JSON.parse(raw) as unknown);
    const hasSubjectInJson = parsed.questions.every((q) => Boolean(q.subjectSlug));
    const uniqueJsonSlugs = [...new Set(parsed.questions.flatMap((q) => (q.subjectSlug ? [q.subjectSlug] : [])))];

    if (hasSubjectInJson) {
      setTargetMode("from_json");
      if (uniqueJsonSlugs.length === 1) {
        const first = parsed.questions[0];
        setImportNewCourseStream(first.inferredStream ?? inferStreamFromSlug(uniqueJsonSlugs[0]));
        if (data?.subjects.some((s) => s.slug === uniqueJsonSlugs[0])) {
          setSelectedCourseSlug(uniqueJsonSlugs[0]);
        }
      }
    } else if (data?.subjects.length) {
      setTargetMode("existing");
    } else {
      setTargetMode("new");
    }

    setPreview({
      rawQuestions: parsed.rawQuestions,
      questions: parsed.questions,
      saved: false,
      savedSlug: null,
    });
    setPreviewIndex(0);
    setNotice(
      `Ready to save ${parsed.questions.length} question${parsed.questions.length === 1 ? "" : "s"}. Review below and tap Save.`,
    );
  }

  async function prepareFile(file: File | undefined) {
    if (!file) return;
    setNotice(null);
    setPreview(null);
    setPreviewIndex(0);
    if (!file.name.toLowerCase().endsWith(".json")) {
      setNotice("Choose a .json file.");
      return;
    }
    if (file.size > MAX_IMPORT_BYTES) {
      setNotice("The JSON file must be 2 MB or smaller.");
      return;
    }

    setReadingFile(true);
    try {
      const raw = await file.text();
      setPastedJson(raw);
      applyPreviewFromRaw(raw);
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "The JSON file could not be read.");
    } finally {
      setReadingFile(false);
    }
  }

  function handlePreviewPastedJson() {
    setNotice(null);
    setPreview(null);
    if (!pastedJson.trim()) {
      setNotice("Paste question JSON first, or upload a .json file.");
      return;
    }
    try {
      applyPreviewFromRaw(pastedJson);
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Invalid JSON text.");
    }
  }

  async function saveImport() {
    if (!preview || preview.saved) return;

    const payload: Record<string, unknown> = { questions: preview.rawQuestions };
    if (examTitle.trim()) payload.examTitle = examTitle.trim();
    const parsedMins = Number.parseInt(examTimerMinutes, 10);
    if (Number.isInteger(parsedMins) && parsedMins >= 1 && parsedMins <= 600) {
      payload.durationMinutes = parsedMins;
    }

    if (targetMode === "existing") {
      if (!selectedCourseSlug) {
        setNotice("Select an existing course first, or switch to 'New course name'.");
        return;
      }
      payload.subjectSlug = selectedCourseSlug;
    } else if (targetMode === "new") {
      const trimmedNew = importNewCourseName.trim();
      if (!trimmedNew) {
        setNotice("Enter a course name to create for these questions.");
        return;
      }
      payload.courseName = trimmedNew;
      payload.stream = importNewCourseStream;
    } else {
      const uniqueSlugs = [...new Set(preview.questions.flatMap((q) => (q.subjectSlug ? [q.subjectSlug] : [])))];
      if (uniqueSlugs.length === 0) {
        setNotice("No subject found in JSON. Select an existing course or enter a new course name.");
        return;
      }
      if (uniqueSlugs.length === 1 && !data?.subjects.some((s) => s.slug === uniqueSlugs[0])) {
        payload.stream = importNewCourseStream;
      }
    }

    setSavingImport(true);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/questions/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json()) as {
        imported?: number;
        createdCourses?: { name: string; slug: string; stream: AcademicStream }[];
        createdExams?: { id: string; name: string; year: number; month: number | null; count: number }[];
        announcements?: { notifications: number; telegramSent: number; telegramFailed: number };
        targetSlug?: string | null;
        warning?: string;
        error?: string;
      };
      if (!response.ok) throw new Error(body.error ?? "Questions could not be saved.");
      const nextSlug = body.createdCourses?.[0]?.slug ?? body.targetSlug ?? null;
      const createdNames = (body.createdCourses ?? []).map((c) => `${c.name} (${getStreamLabel(c.stream)})`);
      const examSummary = (body.createdExams ?? [])
        .map((exam) => `"${exam.year} ${exam.name}" (${exam.count} q)`)
        .join(", ");
      setPreview((current) => (current ? { ...current, saved: true, savedSlug: nextSlug } : current));
      setNotice(
        [
          examSummary
            ? `Saved as separate exam ${examSummary}.`
            : `Saved ${body.imported ?? 0} question${body.imported === 1 ? "" : "s"} to the question bank!`,
          createdNames.length > 0 ? `Created course: ${createdNames.join(", ")}.` : null,
          body.announcements
            ? `Created ${body.announcements.notifications} in-app announcement(s); Telegram sent ${body.announcements.telegramSent}.`
            : null,
          body.warning,
        ]
          .filter(Boolean)
          .join(" "),
      );
      setExamTitle("");
      if (body.createdCourses?.[0]) {
        setImportNewCourseName("");
        setSelectedCourseSlug(body.createdCourses[0].slug);
      }
      await loadDashboard();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Questions could not be saved.");
    } finally {
      setSavingImport(false);
    }
  }

  async function saveExamTimer(exam: Exam) {
    const rawValue = examTimerDrafts[exam.id] ?? String(exam.duration_minutes ?? 180);
    const mins = Number.parseInt(rawValue, 10);
    if (!Number.isInteger(mins) || mins < 1 || mins > 600) {
      setExamTimerNotice({ kind: "error", text: "Timer must be between 1 and 600 minutes." });
      return;
    }
    setSavingExamId(exam.id);
    setExamTimerNotice(null);
    try {
      const res = await fetch(`/api/admin/exams/${exam.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ durationMinutes: mins }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Could not update exam timer.");
      setExamTimerNotice({ kind: "ok", text: `Updated "${exam.year} ${exam.name}" timer to ${mins} minutes.` });
      await loadDashboard();
    } catch (caught) {
      setExamTimerNotice({
        kind: "error",
        text: caught instanceof Error ? caught.message : "Could not update exam timer.",
      });
    } finally {
      setSavingExamId(null);
    }
  }

  async function setSuspended(user: AdminUser) {
    setBusyUserId(user.id);
    setStudentNotice(null);
    try {
      const response = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_suspended: !user.is_suspended }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Student account could not be updated.");
      await loadDashboard();
      setStudentNotice({
        kind: "ok",
        text: user.is_suspended ? "Student account reactivated." : "Student account suspended.",
      });
    } catch (caught) {
      setStudentNotice({
        kind: "error",
        text: caught instanceof Error ? caught.message : "Student account could not be updated.",
      });
    } finally {
      setBusyUserId(null);
    }
  }

  async function sendStudentMessage(user: AdminUser) {
    const trimmed = messageDraft.trim();
    if (!trimmed) {
      setStudentNotice({ kind: "error", text: "Type a message first." });
      return;
    }
    setSendingMessage(true);
    setStudentNotice(null);
    try {
      const response = await fetch(`/api/admin/users/${user.id}/message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Message could not be sent.");
      setMessageDraft("");
      setMessagingUserId(null);
      setStudentNotice({
        kind: "ok",
        text: `Message sent to ${user.display_name || "student"} on Telegram!`,
      });
    } catch (caught) {
      setStudentNotice({
        kind: "error",
        text: caught instanceof Error ? caught.message : "Message could not be sent.",
      });
    } finally {
      setSendingMessage(false);
    }
  }

  const currentQuestion = preview?.questions[previewIndex] ?? null;
  const effectiveSlug =
    targetMode === "existing"
      ? selectedCourseSlug
      : targetMode === "new"
        ? slugifyCourseName(importNewCourseName)
        : currentQuestion?.subjectSlug ?? "";
  const existingTarget = effectiveSlug
    ? data?.subjects.find((subject) => subject.slug === effectiveSlug)
    : null;
  const isNewCourseFromJson =
    targetMode === "from_json" && Boolean(effectiveSlug) && !existingTarget;
  const currentCourseLabel =
    targetMode === "new" && importNewCourseName.trim()
      ? `${importNewCourseName.trim()} (new · ${getStreamLabel(importNewCourseStream)})`
      : existingTarget?.name ??
        (isNewCourseFromJson && currentQuestion?.subjectName
          ? `${currentQuestion.subjectName} (auto-create · ${getStreamLabel(importNewCourseStream)})`
          : currentQuestion?.subjectName ?? (effectiveSlug || "Unassigned"));
  const currentExam = currentQuestion?.examId
    ? data?.exams.find((exam) => exam.id === currentQuestion.examId)
    : null;
  const practiceSubjectSlug =
    preview?.savedSlug ?? (existingTarget ? existingTarget.slug : null);
  const templateJson = buildTemplate(
    existingTarget?.name ?? data?.subjects[0]?.name ?? "Economics",
  );

  const fullAccessUsersCount = (data?.users ?? []).filter((u) => Boolean(u.active_plan)).length;

  if (!data && !error) return <div className="page-wrap"><LoadingState label="Loading admin dashboard…" /></div>;
  if (error && !data) {
    return (
      <div className="page-wrap">
        <PageHeader />
        <ErrorState message={error} />
        <p className="admin-help">
          Admin access uses the server-only <code>TELEGRAM_ADMIN_IDS</code> allowlist. Add your numeric Telegram ID to the environment, then redeploy.
        </p>
      </div>
    );
  }

  return (
    <div className="page-wrap admin-page">
      <PageHeader />

      {data?.streamColumnReady === false ? (
        <div className="admin-warning" role="alert">
          <strong>Database migration pending:</strong> Run <code>npx supabase db push --remote</code> to persist custom Natural / Social Science stream assignments.
        </div>
      ) : null}

      {/* Summary Stats */}
      <div className="admin-stats">
        <button type="button" className="admin-stat is-clickable" onClick={() => setActiveTab("payments")}>
          <span className="admin-stat-icon is-amber" aria-hidden="true">💳</span>
          <div>
            <strong>{pendingPaymentsCount}</strong>
            <small>Pending payments</small>
          </div>
        </button>
        <button type="button" className="admin-stat is-clickable" onClick={() => setActiveTab("students")}>
          <span className="admin-stat-icon" aria-hidden="true">👥</span>
          <div>
            <strong>{data?.totalUsers ?? 0}</strong>
            <small>Students ({fullAccessUsersCount} paid)</small>
          </div>
        </button>
        <button type="button" className="admin-stat is-clickable" onClick={() => setActiveTab("courses")}>
          <span className="admin-stat-icon is-blue" aria-hidden="true">📚</span>
          <div>
            <strong>{data?.subjects.length ?? 0}</strong>
            <small>Courses</small>
          </div>
        </button>
        <button type="button" className="admin-stat is-clickable" onClick={() => setActiveTab("upload")}>
          <span className="admin-stat-icon is-purple" aria-hidden="true">✎</span>
          <div>
            <strong>{data?.totalQuestions ?? 0}</strong>
            <small>Questions</small>
          </div>
        </button>
      </div>

      {/* Clear Tab Navigation */}
      <nav className="admin-tabs" role="tablist" aria-label="Admin sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "analytics"}
          className={`admin-tab-btn${activeTab === "analytics" ? " active" : ""}`}
          onClick={() => setActiveTab("analytics")}
        >
          <span>📊 Analytics</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "payments"}
          className={`admin-tab-btn${activeTab === "payments" ? " active" : ""}`}
          onClick={() => setActiveTab("payments")}
        >
          <span>💳 Payments</span>
          {pendingPaymentsCount > 0 ? <span className="admin-tab-badge">{pendingPaymentsCount}</span> : null}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "students"}
          className={`admin-tab-btn${activeTab === "students" ? " active" : ""}`}
          onClick={() => setActiveTab("students")}
        >
          <span>👥 Students</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "courses"}
          className={`admin-tab-btn${activeTab === "courses" ? " active" : ""}`}
          onClick={() => setActiveTab("courses")}
        >
          <span>📚 Courses</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "questions"}
          className={`admin-tab-btn${activeTab === "questions" ? " active" : ""}`}
          onClick={() => setActiveTab("questions")}
        >
          <span>✎ Questions</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "upload"}
          className={`admin-tab-btn${activeTab === "upload" ? " active" : ""}`}
          onClick={() => setActiveTab("upload")}
        >
          <span>📤 Upload JSON</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "broadcast"}
          className={`admin-tab-btn${activeTab === "broadcast" ? " active" : ""}`}
          onClick={() => setActiveTab("broadcast")}
        >
          <span>📢 Broadcast</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "growth"}
          className={`admin-tab-btn${activeTab === "growth" ? " active" : ""}`}
          onClick={() => setActiveTab("growth")}
        >
          <span>🚀 Growth</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "backup"}
          className={`admin-tab-btn${activeTab === "backup" ? " active" : ""}`}
          onClick={() => setActiveTab("backup")}
        >
          <span>💾 Backup</span>
        </button>
      </nav>

      {/* TAB: Growth (Promo Codes, Mock Exams, Daily Quiz) */}
      {activeTab === "growth" ? (
        <AdminGrowthPanel subjects={data?.subjects ?? []} exams={data?.exams ?? []} />
      ) : null}

      {/* TAB: Analytics */}
      {activeTab === "analytics" ? <AdminAnalyticsPanel /> : null}

      {/* TAB: Visual Question Editor */}
      {activeTab === "questions" ? (
        <AdminQuestionsPanel
          subjects={data?.subjects ?? []}
          exams={data?.exams ?? []}
          onDataChanged={() => void loadDashboard()}
        />
      ) : null}

      {/* TAB: Backup & Export */}
      {activeTab === "backup" ? <AdminBackupPanel /> : null}

      {/* TAB 5: Broadcast Messaging */}
      {activeTab === "broadcast" ? <AdminBroadcastPanel /> : null}

      {/* TAB 1: Payments */}
      {activeTab === "payments" ? (
        <AdminPaymentsPanel
          onAccessChanged={() => void loadDashboard()}
          onPendingCountChange={setPendingPaymentsCount}
        />
      ) : null}

      {/* TAB 2: Students */}
      {activeTab === "students" ? (
        <section className="admin-panel" aria-labelledby="users-title">
          <div className="admin-panel-heading">
            <div>
              <p className="eyebrow">STUDENT ACCESS</p>
              <h2 id="users-title">Signed-in students</h2>
            </div>
            <span className="admin-muted">
              {filteredStudents.length} of {data?.totalUsers ?? 0}
            </span>
          </div>

          <div className="admin-filter-row">
            <label className="admin-search-input">
              <span aria-hidden="true">⌕</span>
              <input
                type="search"
                placeholder="Search name, @username, or Telegram ID…"
                value={studentQuery}
                onChange={(e) => setStudentQuery(e.target.value)}
              />
            </label>
            <div className="admin-target-modes">
              {(
                [
                  { key: "all", label: "All" },
                  { key: "full", label: "Full access" },
                  { key: "free", label: "Free (35 q)" },
                  { key: "suspended", label: "Suspended" },
                ] as const
              ).map((f) => (
                <button
                  type="button"
                  key={f.key}
                  className={`admin-mode-pill${studentFilter === f.key ? " active" : ""}`}
                  onClick={() => setStudentFilter(f.key)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {studentNotice ? (
            <p className={`admin-notice${studentNotice.kind === "error" ? " is-error" : ""}`} role="status">
              {studentNotice.text}
            </p>
          ) : null}

          {filteredStudents.length ? (
            <div className="admin-card-list">
              {filteredStudents.map((user) => {
                const hasFull = Boolean(user.active_plan);
                return (
                  <article className={`admin-item-card${user.is_suspended ? " status-rejected" : hasFull ? " status-approved" : ""}`} key={user.id}>
                    <div className="admin-item-head">
                      <div>
                        <strong>{user.display_name || "Student"}</strong>
                        <small>
                          {user.username ? `@${user.username}` : "No username"} · ID{" "}
                          <code>{user.telegram_id}</code>
                        </small>
                      </div>
                      <div className="admin-badges-group">
                        {hasFull ? (
                          <span className="admin-status active">
                            {user.active_stream ? `${getStreamLabel(user.active_stream)} · ` : ""}
                            {user.active_plan}
                            {user.access_expires_at ? ` · until ${new Date(user.access_expires_at).toLocaleDateString()}` : ""}
                          </span>
                        ) : (
                          <span className="admin-status is-free-pill">Free (35 q)</span>
                        )}
                        {user.is_suspended ? <span className="admin-status suspended">Suspended</span> : null}
                      </div>
                    </div>

                    <div className="admin-student-controls">
                      <AdminGrantAccessControl
                        userId={user.id}
                        activePlan={user.active_plan ?? null}
                        activeStream={user.active_stream ?? null}
                        accessExpiresAt={user.access_expires_at ?? null}
                        onUpdated={(msg, kind) => {
                          setStudentNotice({ kind: kind ?? "ok", text: msg });
                          void loadDashboard();
                        }}
                      />
                      <div className="admin-row-actions">
                        <button
                          className="admin-action"
                          type="button"
                          onClick={() => {
                            if (messagingUserId === user.id) {
                              setMessagingUserId(null);
                            } else {
                              setMessagingUserId(user.id);
                              setMessageDraft("");
                            }
                          }}
                        >
                          ✉ Message
                        </button>
                        <button
                          className="admin-action admin-action-danger"
                          type="button"
                          disabled={busyUserId === user.id}
                          onClick={() => void setSuspended(user)}
                        >
                          {busyUserId === user.id ? "Saving…" : user.is_suspended ? "Reactivate account" : "Suspend account"}
                        </button>
                      </div>
                    </div>

                    {messagingUserId === user.id ? (
                      <div className="admin-message-box">
                        <textarea
                          className="admin-json-textarea"
                          rows={3}
                          maxLength={2000}
                          placeholder={`Write a Telegram message to ${user.display_name || "this student"}…`}
                          value={messageDraft}
                          onChange={(e) => setMessageDraft(e.target.value)}
                        />
                        <div className="admin-row-actions">
                          <button
                            type="button"
                            className="admin-action admin-action-approve"
                            disabled={sendingMessage}
                            onClick={() => void sendStudentMessage(user)}
                          >
                            {sendingMessage ? "Sending…" : "Send on Telegram →"}
                          </button>
                          <button
                            type="button"
                            className="admin-action"
                            disabled={sendingMessage}
                            onClick={() => setMessagingUserId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="admin-empty-box">No students match this filter.</p>
          )}
        </section>
      ) : null}

      {/* TAB 3: Courses */}
      {activeTab === "courses" ? (
        <section className="admin-panel" aria-labelledby="courses-title">
          <div className="admin-panel-heading">
            <div>
              <p className="eyebrow">COURSES &amp; STREAMS</p>
              <h2 id="courses-title">Manage courses</h2>
            </div>
            <span className="admin-muted">{data?.subjects.length ?? 0} total</span>
          </div>
          <p className="admin-panel-copy">
            Add courses under <strong>Natural Science</strong>, <strong>Social Science</strong>, or <strong>Both Streams</strong>.
          </p>

          <form className="admin-course-form" onSubmit={(event) => void handleCreateCourse(event)}>
            <label className="admin-field">
              <span>Course name</span>
              <input
                type="text"
                required
                placeholder="e.g. Biology, History, Economics"
                value={courseName}
                onChange={(event) => {
                  const next = event.target.value;
                  setCourseName(next);
                  if (!slugTouched) setCourseSlug(slugifyCourseName(next));
                }}
              />
            </label>
            <label className="admin-field">
              <span>Stream</span>
              <select
                value={courseStream}
                onChange={(event) => setCourseStream(event.target.value as AcademicStream)}
              >
                {STREAM_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="admin-field">
              <span>Slug (URL id)</span>
              <input
                type="text"
                placeholder="auto-generated"
                value={courseSlug}
                onChange={(event) => {
                  setSlugTouched(true);
                  setCourseSlug(event.target.value.toLowerCase());
                }}
              />
            </label>
            <label className="admin-field">
              <span>Description (optional)</span>
              <input
                type="text"
                placeholder="Short note shown on course card"
                value={courseDescription}
                onChange={(event) => setCourseDescription(event.target.value)}
              />
            </label>
            <label className="admin-field admin-field-full">
              <span>Cover image URL (optional — auto-assigned if left blank)</span>
              <input
                type="url"
                placeholder="https://images.unsplash.com/..."
                value={courseImageUrl}
                onChange={(event) => setCourseImageUrl(event.target.value)}
              />
            </label>
            <button className="practice-primary-button admin-submit-btn" type="submit" disabled={creatingCourse}>
              {creatingCourse ? "Adding…" : "+ Add course"}
            </button>
          </form>

          {courseNotice ? <p className="admin-notice" role="status">{courseNotice}</p> : null}

          {data?.subjects.length ? (
            <div className="admin-card-list admin-courses-list">
              {data.subjects.map((course) => {
                const cover = getCourseCover(course.slug, course.name, course.image_url);
                return (
                <article className="admin-item-card" key={course.id}>
                  <div className="admin-item-head">
                    <div className="admin-course-lead">
                      <span
                        className="admin-course-thumb"
                        style={{ backgroundImage: `url("${cover.imageUrl}")` }}
                        aria-hidden="true"
                      />
                      <div>
                        <strong className="ref-course-title">{course.name}</strong>
                        <small>
                          <code>{course.slug}</code> · {course.questionCount} questions
                        </small>
                      </div>
                    </div>
                    <select
                      className="admin-inline-select"
                      value={course.stream}
                      disabled={busyCourseId === course.id}
                      aria-label={`Stream for ${course.name}`}
                      onChange={(event) => void handleCourseStreamChange(course, event.target.value as AcademicStream)}
                    >
                      {STREAM_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="admin-course-img-row">
                    <input
                      type="url"
                      placeholder="Custom https:// cover image URL (leave blank for auto)"
                      value={imageDrafts[course.id] ?? course.image_url ?? ""}
                      onChange={(e) => setImageDrafts((curr) => ({ ...curr, [course.id]: e.target.value }))}
                    />
                    <button
                      type="button"
                      className="admin-action admin-action-approve"
                      disabled={busyCourseId === course.id}
                      onClick={() => void handleCourseImageSave(course)}
                    >
                      Save img
                    </button>
                  </div>
                  <div className="admin-item-actions">
                    <Link className="admin-action" href={`/subjects/${course.slug}`}>
                      Open course ↗
                    </Link>
                    <button
                      type="button"
                      className="admin-action admin-action-danger"
                      disabled={busyCourseId === course.id || course.questionCount > 0}
                      title={course.questionCount > 0 ? "Cannot delete a course with questions" : "Delete empty course"}
                      onClick={() => void handleDeleteCourse(course)}
                    >
                      Delete
                    </button>
                  </div>
                </article>
                );
              })}
            </div>
          ) : (
            <p className="admin-empty-box">No courses yet. Add your first course above or upload JSON.</p>
          )}
        </section>
      ) : null}

      {/* TAB 4: Upload JSON */}
      {activeTab === "upload" ? (
        <section className="admin-panel" aria-labelledby="import-title">
          <div className="admin-panel-heading">
            <div>
              <p className="eyebrow">QUESTION BANK</p>
              <h2 id="import-title">Upload question JSON</h2>
            </div>
            <a
              className="text-link"
              href={`data:application/json;charset=utf-8,${encodeURIComponent(templateJson)}`}
              download="euee-question-template.json"
            >
              Template ↗
            </a>
          </div>
          <p className="admin-panel-copy">
            Every uploaded JSON creates its own <strong>separate exam paper</strong> (never merges same-year uploads). Supports both ESSLCE and original formats.
          </p>

          <div className="admin-target-fields admin-target-fields-2">
            <label className="admin-field">
              <span>Exam / paper label (optional)</span>
              <input
                type="text"
                placeholder="e.g. Morning Paper, Set 2"
                value={examTitle}
                onChange={(event) => setExamTitle(event.target.value)}
              />
            </label>
            <label className="admin-field">
              <span>Exam timer (minutes)</span>
              <input
                type="number"
                min={1}
                max={600}
                placeholder="180"
                value={examTimerMinutes}
                onChange={(event) => setExamTimerMinutes(event.target.value)}
              />
            </label>
          </div>

          <div className="admin-target-modes" role="radiogroup" aria-label="Course assignment mode">
            <button
              type="button"
              className={`admin-mode-pill${targetMode === "from_json" ? " active" : ""}`}
              onClick={() => setTargetMode("from_json")}
            >
              Auto from JSON
            </button>
            <button
              type="button"
              className={`admin-mode-pill${targetMode === "existing" ? " active" : ""}`}
              onClick={() => setTargetMode("existing")}
            >
              Existing course
            </button>
            <button
              type="button"
              className={`admin-mode-pill${targetMode === "new" ? " active" : ""}`}
              onClick={() => setTargetMode("new")}
            >
              + New course
            </button>
          </div>

          {targetMode === "existing" ? (
            <div className="admin-target-fields">
              <label className="admin-field">
                <span>Target course</span>
                <select
                  value={selectedCourseSlug}
                  onChange={(event) => setSelectedCourseSlug(event.target.value)}
                >
                  {data?.subjects.length ? (
                    data.subjects.map((subject) => (
                      <option key={subject.id} value={subject.slug}>
                        {subject.name} — {getStreamLabel(subject.stream)} ({subject.questionCount} q)
                      </option>
                    ))
                  ) : (
                    <option value="">No courses yet</option>
                  )}
                </select>
              </label>
            </div>
          ) : null}

          {targetMode === "new" ? (
            <div className="admin-target-fields admin-target-fields-2">
              <label className="admin-field">
                <span>New course name</span>
                <input
                  type="text"
                  placeholder="e.g. Economics"
                  value={importNewCourseName}
                  onChange={(event) => setImportNewCourseName(event.target.value)}
                />
              </label>
              <label className="admin-field">
                <span>Stream</span>
                <select
                  value={importNewCourseStream}
                  onChange={(event) => setImportNewCourseStream(event.target.value as AcademicStream)}
                >
                  {STREAM_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : null}

          {isNewCourseFromJson ? (
            <div className="admin-target-fields">
              <label className="admin-field">
                <span>Stream for new course “{currentQuestion?.subjectName}”</span>
                <select
                  value={importNewCourseStream}
                  onChange={(event) => setImportNewCourseStream(event.target.value as AcademicStream)}
                >
                  {STREAM_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : null}

          <label className="admin-file-picker">
            <span aria-hidden="true">↑</span>
            <span>
              {readingFile ? "Reading JSON…" : "Choose a JSON file"}
              <small>Max 2 MB · array [...] or {"{ \"questions\": [...] }"}</small>
            </span>
            <input
              type="file"
              accept="application/json,.json"
              disabled={readingFile || savingImport}
              onChange={(event) => {
                void prepareFile(event.target.files?.[0]);
                event.currentTarget.value = "";
              }}
            />
          </label>

          <details className="admin-paste-details">
            <summary>Or paste JSON directly</summary>
            <textarea
              className="admin-json-textarea"
              rows={7}
              placeholder='[{"question":"...","options":{"A":"...","B":"...","C":"...","D":"..."},"correctAnswer":"B","subject":"Economics","topic":"Fiscal Policy","year":2026,"month":"July","source":"ESSLCE 2026 July","difficulty":"easy"}]'
              value={pastedJson}
              onChange={(event) => setPastedJson(event.target.value)}
            />
            <button type="button" className="admin-action" onClick={handlePreviewPastedJson}>
              Preview pasted JSON
            </button>
          </details>

          {notice ? <p className="admin-notice" role="status">{notice}</p> : null}

          {preview && currentQuestion ? (
            <div className="admin-question-preview">
              <div className="admin-import-top-bar">
                <div>
                  <strong>
                    {preview.questions.length} question{preview.questions.length === 1 ? "" : "s"} ready
                  </strong>
                  <small className="admin-muted">Target: {currentCourseLabel}</small>
                </div>
                {preview.saved ? (
                  <div className="admin-row-actions">
                    <span className="admin-saved-label" role="status">✓ Saved!</span>
                    {practiceSubjectSlug ? (
                      <Link className="admin-action" href={`/subjects/${practiceSubjectSlug}`}>
                        View course ↗
                      </Link>
                    ) : null}
                  </div>
                ) : (
                  <button
                    className="practice-primary-button"
                    type="button"
                    disabled={savingImport}
                    onClick={() => void saveImport()}
                  >
                    {savingImport
                      ? "Saving…"
                      : `Save ${preview.questions.length} question${preview.questions.length === 1 ? "" : "s"}`}
                  </button>
                )}
              </div>

              <div className="admin-preview-badges">
                <span>
                  Question {previewIndex + 1} of {preview.questions.length}
                </span>
                <span>{currentQuestion.subjectName ?? currentCourseLabel}</span>
                {currentQuestion.topicName ? <span>{currentQuestion.topicName}</span> : null}
                {currentQuestion.source ? <span>{currentQuestion.source}</span> : null}
                {currentExam ? <span>{currentExam.name} {currentExam.year}</span> : null}
                <span>Answer: {currentQuestion.correctAnswer}</span>
              </div>

              <div className="admin-preview-question-text">
                <MathContent content={currentQuestion.questionText} />
              </div>

              {currentQuestion.imageUrl ? (
                <Image
                  className="admin-preview-image"
                  src={currentQuestion.imageUrl}
                  alt="Question illustration"
                  width={1200}
                  height={800}
                  unoptimized
                />
              ) : null}

              <div className="admin-preview-options" aria-label="Answer options">
                {(["A", "B", "C", "D"] as const).map((answer) => (
                  <div
                    className={`admin-preview-option${answer === currentQuestion.correctAnswer ? " is-answer" : ""}`}
                    key={answer}
                  >
                    <strong>{answer}.</strong>
                    <MathContent content={currentQuestion.options[answer]} />
                  </div>
                ))}
              </div>

              {currentQuestion.explanation ? (
                <div className="admin-preview-explanation">
                  <strong>Explanation: </strong>
                  <MathContent content={currentQuestion.explanation} />
                </div>
              ) : null}

              <div className="admin-preview-navigation">
                <button
                  className="admin-action"
                  type="button"
                  disabled={previewIndex === 0}
                  onClick={() => setPreviewIndex((index) => index - 1)}
                >
                  ← Previous
                </button>
                <button
                  className="admin-action"
                  type="button"
                  disabled={previewIndex === preview.questions.length - 1}
                  onClick={() => setPreviewIndex((index) => index + 1)}
                >
                  Next →
                </button>
              </div>
            </div>
          ) : null}

          {/* Edit Timer for Any Uploaded Exam */}
          {data?.exams.length ? (
            <div className="admin-price-editor admin-exam-timers">
              <div className="admin-price-editor-head">
                <strong>Uploaded exam timers (minutes)</strong>
                <small className="admin-muted">Edit the countdown time for any exam paper (e.g. 90 = 1h 30m, 180 = 3h).</small>
              </div>
              <div className="admin-price-grid">
                {data.exams.map((exam) => (
                  <div className="admin-price-row is-exam-row" key={exam.id}>
                    <strong>
                      {exam.year} {exam.name}
                    </strong>
                    <label className="admin-price-input">
                      <span>Min</span>
                      <input
                        type="number"
                        min={1}
                        max={600}
                        value={examTimerDrafts[exam.id] ?? String(exam.duration_minutes ?? 180)}
                        onChange={(e) =>
                          setExamTimerDrafts((curr) => ({ ...curr, [exam.id]: e.target.value }))
                        }
                      />
                    </label>
                    <button
                      type="button"
                      className="admin-action admin-action-approve"
                      disabled={savingExamId === exam.id}
                      onClick={() => void saveExamTimer(exam)}
                    >
                      {savingExamId === exam.id ? "…" : "Save"}
                    </button>
                  </div>
                ))}
              </div>
              {examTimerNotice ? (
                <p className={`admin-notice${examTimerNotice.kind === "error" ? " is-error" : ""}`} role="status">
                  {examTimerNotice.text}
                </p>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function PageHeader() {
  return (
    <div className="page-intro admin-page-intro">
      <p className="eyebrow">EUEE EXAM</p>
      <h1>Admin dashboard</h1>
      <p className="welcome-copy">Track revenue, review payments, edit questions, manage courses, upload exams, and export backups.</p>
    </div>
  );
}
