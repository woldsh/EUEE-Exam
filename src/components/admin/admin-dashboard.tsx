"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { MathContent } from "@/components/practice/math-content";
import { ErrorState, LoadingState } from "@/components/ui/states";
import {
  MAX_IMPORT_BYTES,
  parseAndNormalizeQuestions,
  type NormalizedImportQuestion,
} from "@/lib/questions/normalize-import";
import { getStreamLabel, inferStreamFromSlug, slugifyCourseName, STREAM_OPTIONS } from "@/lib/streams";
import type { AcademicStream } from "@/lib/supabase/database.types";

type AdminUser = {
  id: string;
  telegram_id: string;
  display_name: string | null;
  username: string | null;
  is_suspended: boolean;
  created_at: string;
};
type Subject = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  stream: AcademicStream;
  questionCount: number;
};
type Exam = { id: string; name: string; year: number; month: number | null };
type DashboardData = {
  users: AdminUser[];
  totalUsers: number;
  subjects: Subject[];
  exams: Exam[];
  totalQuestions: number;
  streamColumnReady?: boolean;
};
type AdminSubscription = {
  id: string;
  user_id: string;
  plan_id: "monthly" | "quarterly" | "yearly";
  amount_etb: number;
  duration_days: number;
  payment_method: "telebirr" | "cbe";
  transaction_reference: string;
  status: "pending" | "approved" | "rejected";
  admin_note: string | null;
  approved_at: string | null;
  expires_at: string | null;
  created_at: string;
  user: { id: string; display_name: string | null; username: string | null; telegram_id: string } | null;
  subject: { id: string; name: string; slug: string } | null;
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
  const [data, setData] = useState<DashboardData | null>(null);
  const [subscriptions, setSubscriptions] = useState<AdminSubscription[]>([]);
  const [subsTableReady, setSubsTableReady] = useState(true);
  const [busySubId, setBusySubId] = useState<string | null>(null);
  const [subNotice, setSubNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [busyCourseId, setBusyCourseId] = useState<string | null>(null);

  // Add course form state
  const [courseName, setCourseName] = useState("");
  const [courseSlug, setCourseSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [courseStream, setCourseStream] = useState<AcademicStream>("natural-science");
  const [courseDescription, setCourseDescription] = useState("");
  const [creatingCourse, setCreatingCourse] = useState(false);
  const [courseNotice, setCourseNotice] = useState<string | null>(null);

  // JSON question importer state
  const [targetMode, setTargetMode] = useState<ImportTargetMode>("from_json");
  const [selectedCourseSlug, setSelectedCourseSlug] = useState("");
  const [importNewCourseName, setImportNewCourseName] = useState("");
  const [importNewCourseStream, setImportNewCourseStream] = useState<AcademicStream>("social-science");
  const [examTitle, setExamTitle] = useState("");
  const [pastedJson, setPastedJson] = useState("");
  const [readingFile, setReadingFile] = useState(false);
  const [savingImport, setSavingImport] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [previewIndex, setPreviewIndex] = useState(0);

  async function loadSubscriptions() {
    try {
      const response = await fetch("/api/admin/subscriptions", { cache: "no-store" });
      if (!response.ok) return;
      const body = (await response.json()) as { subscriptions: AdminSubscription[]; tableReady: boolean };
      setSubscriptions(body.subscriptions ?? []);
      setSubsTableReady(body.tableReady);
    } catch {
      // Ignore transient error.
    }
  }

  async function loadDashboard() {
    try {
      const next = await fetchDashboard();
      setData(next);
      setError(null);
      setSelectedCourseSlug((current) => {
        if (current && next.subjects.some((s) => s.slug === current)) return current;
        return next.subjects[0]?.slug ?? "";
      });
      await loadSubscriptions();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Dashboard data could not be loaded.");
    }
  }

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
      .then(async (res) => {
        if (!res.ok || !active) return;
        const body = (await res.json()) as { subscriptions: AdminSubscription[]; tableReady: boolean };
        if (!active) return;
        setSubscriptions(body.subscriptions ?? []);
        setSubsTableReady(body.tableReady);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function handleSubscriptionAction(sub: AdminSubscription, action: "approve" | "reject" | "revoke") {
    setBusySubId(sub.id);
    setSubNotice(null);
    try {
      const response = await fetch(`/api/admin/subscriptions/${sub.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Subscription could not be updated.");
      setSubNotice(
        action === "approve"
          ? `Approved ${sub.user?.display_name ?? "student"} — full access unlocked!`
          : action === "revoke"
            ? `Revoked access for ${sub.user?.display_name ?? "student"}.`
            : `Rejected request ${sub.transaction_reference}.`,
      );
      await loadSubscriptions();
    } catch (caught) {
      setSubNotice(caught instanceof Error ? caught.message : "Subscription could not be updated.");
    } finally {
      setBusySubId(null);
    }
  }

  async function handleManualGrant(user: AdminUser, planId: "monthly" | "quarterly" | "yearly") {
    setBusyUserId(user.id);
    setSubNotice(null);
    try {
      const response = await fetch("/api/admin/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id, planId }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Could not grant access.");
      setSubNotice(`Granted ${planId} full access to ${user.display_name || "student"}.`);
      await loadSubscriptions();
    } catch (caught) {
      setSubNotice(caught instanceof Error ? caught.message : "Could not grant access.");
    } finally {
      setBusyUserId(null);
    }
  }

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
        }),
      });
      const body = (await response.json()) as {
        course?: Subject;
        warning?: string;
        error?: string;
      };
      if (!response.ok) throw new Error(body.error ?? "Course could not be created.");
      setCourseName("");
      setCourseSlug("");
      setSlugTouched(false);
      setCourseDescription("");
      setCourseNotice(
        body.warning
          ? `Added "${body.course?.name ?? trimmedName}". ${body.warning}`
          : `Added course "${body.course?.name ?? trimmedName}" to ${getStreamLabel(courseStream)}.`,
      );
      if (body.course?.slug) {
        setSelectedCourseSlug(body.course.slug);
      }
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
    if (examTitle.trim()) {
      payload.examTitle = examTitle.trim();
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
      // Auto-detect from JSON; include chosen stream as default if course needs to be created.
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
        targetSlug?: string | null;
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

  async function setSuspended(user: AdminUser) {
    setBusyUserId(user.id);
    setNotice(null);
    try {
      const response = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_suspended: !user.is_suspended }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Student account could not be updated.");
      await loadDashboard();
      setNotice(user.is_suspended ? "Student account reactivated." : "Student account suspended.");
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Student account could not be updated.");
    } finally {
      setBusyUserId(null);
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
          ? `${currentQuestion.subjectName} (will auto-create · ${getStreamLabel(importNewCourseStream)})`
          : currentQuestion?.subjectName ?? (effectiveSlug || "Unassigned"));
  const currentExam = currentQuestion?.examId
    ? data?.exams.find((exam) => exam.id === currentQuestion.examId)
    : null;
  const practiceSubjectSlug =
    preview?.savedSlug ?? (existingTarget ? existingTarget.slug : null);
  const templateJson = buildTemplate(
    existingTarget?.name ?? data?.subjects[0]?.name ?? "Economics",
  );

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
          <strong>Database migration pending:</strong> Run <code>npx supabase db push --remote</code> to enable the <code>stream</code> column on courses so custom Natural Science / Social Science assignments persist in Supabase.
        </div>
      ) : null}

      <div className="admin-stats">
        <Stat label="Signed-in students" value={data?.totalUsers ?? 0} icon="♙" />
        <Stat label="Questions" value={data?.totalQuestions ?? 0} icon="✎" />
        <Stat label="Courses" value={data?.subjects.length ?? 0} icon="▦" />
        <Stat label="Exams" value={data?.exams.length ?? 0} icon="▤" />
      </div>

      {/* Upload JSON Questions — placed first for fast workflow */}
      <section className="admin-panel" aria-labelledby="import-title">
        <div className="admin-panel-heading">
          <div>
            <p className="eyebrow">CONTENT</p>
            <h2 id="import-title">Upload question JSON</h2>
          </div>
          <a
            className="text-link"
            href={`data:application/json;charset=utf-8,${encodeURIComponent(templateJson)}`}
            download="euee-question-template.json"
          >
            Download template ↗
          </a>
        </div>
        <p className="admin-panel-copy">
          Upload your <strong>ESSLCE / EUEE JSON</strong> file (supports <code>question</code>, <code>correctAnswer</code>, <code>subject</code>, <code>topic</code>, <code>year</code>, <code>month</code>, <code>source</code>, <code>difficulty</code>, <code>image</code> — and the original <code>question_text</code> format). <strong>Every upload is saved as its own separate exam paper</strong> (never merged into previous uploads of the same year — duplicates auto-label as <code>Set 2</code>, <code>Set 3</code>, etc.).
        </p>

        <div className="admin-target-fields">
          <label className="admin-field">
            <span>Exam / paper label (optional — leave blank to auto-name or number as Set 2, Set 3…)</span>
            <input
              type="text"
              placeholder="e.g. ESSLCE Exam (Part 1), Morning Paper, Set 2"
              value={examTitle}
              onChange={(event) => setExamTitle(event.target.value)}
            />
          </label>
        </div>

        <div className="admin-target-modes" role="radiogroup" aria-label="Course assignment mode">
          <button
            type="button"
            className={`admin-mode-pill${targetMode === "from_json" ? " active" : ""}`}
            onClick={() => setTargetMode("from_json")}
          >
            Auto from JSON subject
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
            + New course name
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
                  <option value="">No courses yet — use “Auto from JSON subject” or “+ New course name”</option>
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
            <small>Maximum size: 2 MB · supports array [...] or {"{ \"questions\": [...] }"}</small>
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
          <button
            type="button"
            className="admin-action"
            onClick={handlePreviewPastedJson}
          >
            Preview pasted JSON
          </button>
        </details>

        {notice ? <p className="admin-notice" role="status">{notice}</p> : null}

        {preview && currentQuestion ? (
          <div className="admin-question-preview">
            {/* Prominent top Save bar so admin never has to scroll to save */}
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
                    <Link className="admin-action" href={`/subjects/${practiceSubjectSlug}/practice`}>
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
              {currentExam ? (
                <span>
                  {currentExam.name} {currentExam.year}
                </span>
              ) : null}
              <span>{currentQuestion.difficulty}</span>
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
                ← Previous question
              </button>
              <button
                className="admin-action"
                type="button"
                disabled={previewIndex === preview.questions.length - 1}
                onClick={() => setPreviewIndex((index) => index + 1)}
              >
                Next question →
              </button>
            </div>

            <div className="admin-import-actions">
              {preview.saved ? (
                <>
                  <span className="admin-saved-label" role="status">
                    ✓ Saved to the question bank and visible to students
                  </span>
                  {practiceSubjectSlug ? (
                    <Link className="text-link" href={`/subjects/${practiceSubjectSlug}/practice`}>
                      Practice this course ↗
                    </Link>
                  ) : null}
                </>
              ) : (
                <button
                  className="practice-primary-button"
                  type="button"
                  disabled={savingImport}
                  onClick={() => void saveImport()}
                >
                  {savingImport
                    ? "Saving questions…"
                    : `Save ${preview.questions.length} question${preview.questions.length === 1 ? "" : "s"}`}
                </button>
              )}
              <span className="admin-muted">
                Question number: {currentQuestion.questionNumber ?? previewIndex + 1}
              </span>
            </div>
          </div>
        ) : null}
      </section>

      {/* Add & Manage Courses */}
      <section className="admin-panel" aria-labelledby="courses-title">
        <div className="admin-panel-heading">
          <div>
            <p className="eyebrow">COURSES &amp; STREAMS</p>
            <h2 id="courses-title">Add course name</h2>
          </div>
          <span className="admin-muted">{data?.subjects.length ?? 0} total</span>
        </div>
        <p className="admin-panel-copy">
          Create courses under <strong>Natural Science</strong>, <strong>Social Science</strong>, or <strong>Both Streams</strong>. Students see them immediately after selecting a stream.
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
          <button className="practice-primary-button admin-submit-btn" type="submit" disabled={creatingCourse}>
            {creatingCourse ? "Adding…" : "+ Add course"}
          </button>
        </form>

        {courseNotice ? <p className="admin-notice" role="status">{courseNotice}</p> : null}

        {data?.subjects.length ? (
          <div className="admin-table-wrap admin-courses-table">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Course</th>
                  <th>Stream</th>
                  <th>Questions</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.subjects.map((course) => (
                  <tr key={course.id}>
                    <td>
                      <strong>{course.name}</strong>
                      <small>{course.slug}</small>
                    </td>
                    <td>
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
                    </td>
                    <td>{course.questionCount}</td>
                    <td>
                      <div className="admin-row-actions">
                        <Link className="admin-action" href={`/subjects/${course.slug}`}>
                          Open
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="admin-panel-copy">No courses yet. Add your first course above or upload a question JSON file.</p>
        )}
      </section>

      {/* Subscriptions & Payment Verification */}
      <section className="admin-panel" aria-labelledby="subscriptions-title">
        <div className="admin-panel-heading">
          <div>
            <p className="eyebrow">PAYMENTS &amp; ACCESS</p>
            <h2 id="subscriptions-title">Subscription requests</h2>
          </div>
          <span className="admin-muted">
            {subscriptions.filter((s) => s.status === "pending").length} pending
          </span>
        </div>

        {!subsTableReady ? (
          <div className="admin-warning" role="alert">
            <strong>Subscription migration pending:</strong> Run <code>npx supabase db push --remote</code> to create the <code>subscriptions</code> table for Telebirr/CBE approvals.
          </div>
        ) : null}

        {subNotice ? <p className="admin-notice" role="status">{subNotice}</p> : null}

        {subscriptions.length > 0 ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Plan</th>
                  <th>Payment &amp; Ref</th>
                  <th>Status</th>
                  <th>Expiry</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {subscriptions.map((sub) => {
                  const isExpired =
                    sub.status === "approved" && sub.expires_at && sub.expires_at <= new Date().toISOString();
                  return (
                    <tr key={sub.id}>
                      <td>
                        <strong>{sub.user?.display_name || "Student"}</strong>
                        <small>{sub.user?.username ? `@${sub.user.username}` : sub.user?.telegram_id ?? ""}</small>
                      </td>
                      <td>
                        <strong>{sub.plan_id}</strong>
                        <small>ETB {sub.amount_etb}</small>
                      </td>
                      <td>
                        <strong>{sub.payment_method.toUpperCase()}</strong>
                        <small>{sub.transaction_reference}</small>
                      </td>
                      <td>
                        <span className={`sub-status-badge status-${isExpired ? "expired" : sub.status}`}>
                          {isExpired ? "Expired" : sub.status}
                        </span>
                      </td>
                      <td>{sub.expires_at ? new Date(sub.expires_at).toLocaleDateString() : "—"}</td>
                      <td>
                        <div className="admin-row-actions">
                          {sub.status !== "approved" ? (
                            <button
                              type="button"
                              className="admin-action admin-action-approve"
                              disabled={busySubId === sub.id}
                              onClick={() => void handleSubscriptionAction(sub, "approve")}
                            >
                              {busySubId === sub.id ? "…" : "Approve"}
                            </button>
                          ) : null}
                          {sub.status === "pending" ? (
                            <button
                              type="button"
                              className="admin-action admin-action-danger"
                              disabled={busySubId === sub.id}
                              onClick={() => void handleSubscriptionAction(sub, "reject")}
                            >
                              Reject
                            </button>
                          ) : sub.status === "approved" && !isExpired ? (
                            <button
                              type="button"
                              className="admin-action admin-action-danger"
                              disabled={busySubId === sub.id}
                              onClick={() => void handleSubscriptionAction(sub, "revoke")}
                            >
                              Revoke
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="admin-panel-copy">No subscription payment requests yet.</p>
        )}
      </section>

      {/* Signed-in Students */}
      <section className="admin-panel" aria-labelledby="users-title">
        <div className="admin-panel-heading">
          <div>
            <p className="eyebrow">ACCOUNTS</p>
            <h2 id="users-title">Signed-in students</h2>
          </div>
          <span className="admin-muted">
            Showing latest {data?.users.length ?? 0} of {data?.totalUsers ?? 0}
          </span>
        </div>
        {data?.users.length ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Telegram ID</th>
                  <th>Joined</th>
                  <th>Status</th>
                  <th>Access</th>
                </tr>
              </thead>
              <tbody>
                {data.users.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <strong>{user.display_name || "Student"}</strong>
                      <small>{user.username ? `@${user.username}` : "No username"}</small>
                    </td>
                    <td>{user.telegram_id}</td>
                    <td>{new Date(user.created_at).toLocaleDateString()}</td>
                    <td>
                      <span className={`admin-status ${user.is_suspended ? "suspended" : "active"}`}>
                        {user.is_suspended ? "Suspended" : "Active"}
                      </span>
                    </td>
                    <td>
                      <div className="admin-row-actions">
                        <button
                          className="admin-action admin-action-approve"
                          type="button"
                          disabled={busyUserId === user.id}
                          onClick={() => void handleManualGrant(user, "monthly")}
                          title="Grant 30 days full access"
                        >
                          +1m
                        </button>
                        <button
                          className="admin-action"
                          type="button"
                          disabled={busyUserId === user.id}
                          onClick={() => void setSuspended(user)}
                        >
                          {busyUserId === user.id ? "Saving…" : user.is_suspended ? "Reactivate" : "Suspend"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="admin-panel-copy">No signed-in students yet.</p>
        )}
      </section>
      <div className="admin-footer">
        <span>Courses &amp; JSON question import</span>
        <span>Available slugs: {data?.subjects.map((subject) => subject.slug).join(", ") || "none"}</span>
      </div>
    </div>
  );
}

function PageHeader() {
  return (
    <div className="page-intro admin-page-intro">
      <p className="eyebrow">EUEE PREP</p>
      <h1>Admin dashboard</h1>
      <p className="welcome-copy">Upload question JSON (auto-creates courses &amp; topics), manage streams, and control student access.</p>
    </div>
  );
}

function Stat({ label, value, icon }: { label: string; value: number; icon: string }) {
  return (
    <article className="admin-stat">
      <span className="admin-stat-icon" aria-hidden="true">
        {icon}
      </span>
      <div>
        <strong>{value.toLocaleString()}</strong>
        <small>{label}</small>
      </div>
    </article>
  );
}
