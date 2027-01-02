"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { MathContent } from "@/components/practice/math-content";
import { LoadingState } from "@/components/ui/states";

type SubjectRef = { id: string; name: string; slug: string };
type ExamRef = { id: string; name: string; year: number; month: number | null };

type AnswerLetter = "A" | "B" | "C" | "D";
type Difficulty = "easy" | "medium" | "hard";

type AdminQuestion = {
  id: string;
  subjectId: string;
  subjectName: string;
  subjectSlug: string | null;
  examId: string | null;
  examLabel: string | null;
  topicId: string | null;
  topicName: string | null;
  questionText: string;
  options: Record<AnswerLetter, string>;
  correctAnswer: AnswerLetter;
  explanation: string | null;
  imageUrl: string | null;
  difficulty: Difficulty;
  source: string | null;
  questionNumber: number | null;
  updatedAt: string;
};

type QuestionsResponse = {
  questions: AdminQuestion[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  error?: string;
};

type EditDraft = {
  subjectId: string;
  examId: string;
  topicName: string;
  questionText: string;
  options: Record<AnswerLetter, string>;
  correctAnswer: AnswerLetter;
  explanation: string;
  imageUrl: string;
  difficulty: Difficulty;
  source: string;
  questionNumber: string;
};

function toDraft(q: AdminQuestion): EditDraft {
  return {
    subjectId: q.subjectId,
    examId: q.examId ?? "",
    topicName: q.topicName ?? "",
    questionText: q.questionText,
    options: { ...q.options },
    correctAnswer: q.correctAnswer,
    explanation: q.explanation ?? "",
    imageUrl: q.imageUrl ?? "",
    difficulty: q.difficulty,
    source: q.source ?? "",
    questionNumber: q.questionNumber ? String(q.questionNumber) : "",
  };
}

export function AdminQuestionsPanel({
  subjects,
  exams,
  onDataChanged,
}: {
  subjects: SubjectRef[];
  exams: ExamRef[];
  onDataChanged: () => void;
}) {
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [examId, setExamId] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [hasImage, setHasImage] = useState("");
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<AdminQuestion[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<EditDraft | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadQuestions = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), page_size: "20" });
      if (query.trim()) params.set("q", query.trim());
      if (subjectId) params.set("subject_id", subjectId);
      if (examId) params.set("exam_id", examId);
      if (difficulty) params.set("difficulty", difficulty);
      if (hasImage) params.set("has_image", hasImage);

      const res = await fetch(`/api/admin/questions?${params.toString()}`, { cache: "no-store" });
      const body = (await res.json()) as QuestionsResponse;
      if (!res.ok) throw new Error(body.error ?? "Questions could not be loaded.");
      setItems(body.questions ?? []);
      setTotal(body.total ?? 0);
      setTotalPages(body.totalPages ?? 1);
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Could not load questions." });
    } finally {
      setLoading(false);
    }
  }, [difficulty, examId, hasImage, page, query, subjectId]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page), page_size: "20" });
    if (query.trim()) params.set("q", query.trim());
    if (subjectId) params.set("subject_id", subjectId);
    if (examId) params.set("exam_id", examId);
    if (difficulty) params.set("difficulty", difficulty);
    if (hasImage) params.set("has_image", hasImage);

    void fetch(`/api/admin/questions?${params.toString()}`, { cache: "no-store" })
      .then(async (res) => {
        const body = (await res.json()) as QuestionsResponse;
        if (!res.ok) throw new Error(body.error ?? "Questions could not be loaded.");
        return body;
      })
      .then((body) => {
        if (!active) return;
        setItems(body.questions ?? []);
        setTotal(body.total ?? 0);
        setTotalPages(body.totalPages ?? 1);
      })
      .catch((err: unknown) => {
        if (active) {
          setNotice({ kind: "error", text: err instanceof Error ? err.message : "Could not load questions." });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [difficulty, examId, hasImage, page, query, subjectId]);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setQuery(searchInput);
  }

  function startEdit(q: AdminQuestion) {
    setEditingId(q.id);
    setDraft(toDraft(q));
    setConfirmDeleteId(null);
    setNotice(null);
  }

  async function saveEdit(questionId: string) {
    if (!draft) return;
    setSavingId(questionId);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/questions/${questionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectId: draft.subjectId,
          examId: draft.examId || null,
          topicName: draft.topicName.trim(),
          questionText: draft.questionText,
          options: draft.options,
          correctAnswer: draft.correctAnswer,
          explanation: draft.explanation.trim() || null,
          imageUrl: draft.imageUrl.trim() || null,
          difficulty: draft.difficulty,
          source: draft.source.trim() || null,
          questionNumber: draft.questionNumber.trim() ? Number.parseInt(draft.questionNumber, 10) : null,
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Could not save question.");
      setEditingId(null);
      setDraft(null);
      setNotice({ kind: "ok", text: "Question updated successfully!" });
      await loadQuestions();
      onDataChanged();
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Could not save question." });
    } finally {
      setSavingId(null);
    }
  }

  async function confirmDelete(questionId: string) {
    setDeletingId(questionId);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/questions/${questionId}`, { method: "DELETE" });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Could not delete question.");
      setConfirmDeleteId(null);
      if (editingId === questionId) {
        setEditingId(null);
        setDraft(null);
      }
      setNotice({ kind: "ok", text: "Question deleted." });
      await loadQuestions();
      onDataChanged();
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Could not delete question." });
    } finally {
      setDeletingId(null);
    }
  }

  const trimmedPreviewUrl = draft?.imageUrl.trim() ?? "";
  const isValidPreviewUrl = trimmedPreviewUrl.startsWith("https://");

  return (
    <section className="admin-panel" aria-labelledby="qedit-title">
      <div className="admin-panel-heading">
        <div>
          <p className="eyebrow">VISUAL QUESTION EDITOR</p>
          <h2 id="qedit-title">Search, edit &amp; fix questions</h2>
        </div>
        <span className="admin-muted">{total.toLocaleString()} matching</span>
      </div>
      <p className="admin-panel-copy">
        Fix typos, change answer keys, attach <code>https://</code> images, or delete single questions without re-uploading the whole JSON.
      </p>

      {/* Search & Filters */}
      <form className="qedit-filters" onSubmit={handleSearchSubmit}>
        <label className="admin-search-input qedit-search">
          <span aria-hidden="true">⌕</span>
          <input
            type="search"
            placeholder="Search question text, option, topic, or source…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </label>
        <button type="submit" className="admin-action admin-action-approve">
          Search
        </button>
      </form>

      <div className="qedit-filter-grid">
        <select
          aria-label="Filter by course"
          value={subjectId}
          onChange={(e) => {
            setSubjectId(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All courses</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by exam paper"
          value={examId}
          onChange={(e) => {
            setExamId(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All exam papers</option>
          <option value="none">Unassigned / no paper</option>
          {exams.map((ex) => (
            <option key={ex.id} value={ex.id}>
              {ex.year} {ex.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by difficulty"
          value={difficulty}
          onChange={(e) => {
            setDifficulty(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Any difficulty</option>
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </select>

        <select
          aria-label="Filter by image"
          value={hasImage}
          onChange={(e) => {
            setHasImage(e.target.value);
            setPage(1);
          }}
        >
          <option value="">With or without image</option>
          <option value="true">Has image</option>
          <option value="false">No image</option>
        </select>
      </div>

      {notice ? (
        <p className={`admin-notice${notice.kind === "error" ? " is-error" : ""}`} role="status">
          {notice.text}
        </p>
      ) : null}

      {loading ? (
        <LoadingState label="Loading questions…" />
      ) : items.length === 0 ? (
        <p className="admin-empty-box">No questions match your search filters.</p>
      ) : (
        <div className="admin-card-list">
          {items.map((q) => {
            const isEditing = editingId === q.id && draft !== null;
            return (
              <article className="admin-item-card qedit-card" key={q.id}>
                <div className="admin-item-head">
                  <div className="admin-badges-group">
                    {q.questionNumber ? <span className="admin-status is-free-pill">#{q.questionNumber}</span> : null}
                    <span className="admin-status active">{q.subjectName}</span>
                    {q.examLabel ? <span className="admin-status is-free-pill">{q.examLabel}</span> : null}
                    {q.topicName ? <span className="admin-status is-free-pill">{q.topicName}</span> : null}
                    <span className="admin-status is-free-pill">Ans: {q.correctAnswer}</span>
                    <span className="admin-status is-free-pill">{q.difficulty}</span>
                    {q.imageUrl ? <span className="admin-status pending">🖼 Image</span> : null}
                  </div>
                  <div className="admin-row-actions">
                    <button
                      type="button"
                      className="admin-action"
                      onClick={() => (isEditing ? setEditingId(null) : startEdit(q))}
                    >
                      {isEditing ? "Close" : "✎ Edit"}
                    </button>
                    {confirmDeleteId === q.id ? (
                      <>
                        <button
                          type="button"
                          className="admin-action admin-action-danger"
                          disabled={deletingId === q.id}
                          onClick={() => void confirmDelete(q.id)}
                        >
                          {deletingId === q.id ? "Deleting…" : "Confirm delete"}
                        </button>
                        <button
                          type="button"
                          className="admin-action"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="admin-action admin-action-danger"
                        onClick={() => setConfirmDeleteId(q.id)}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>

                {!isEditing ? (
                  <div className="qedit-preview">
                    <div className="qedit-qtext">
                      <MathContent content={q.questionText} />
                    </div>
                    {q.imageUrl ? (
                      <Image
                        src={q.imageUrl}
                        alt="Question attachment"
                        width={420}
                        height={240}
                        unoptimized
                        className="qedit-thumb"
                      />
                    ) : null}
                    <div className="qedit-options">
                      {(["A", "B", "C", "D"] as const).map((letter) => (
                        <div
                          key={letter}
                          className={`qedit-opt${q.correctAnswer === letter ? " is-correct" : ""}`}
                        >
                          <strong>{letter}.</strong> <MathContent content={q.options[letter]} />
                        </div>
                      ))}
                    </div>
                    {q.explanation ? (
                      <p className="qedit-expl">
                        <strong>Explanation:</strong> <MathContent content={q.explanation} />
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <div className="qedit-form">
                    <div className="qedit-meta-grid">
                      <label className="admin-field">
                        <span>Course</span>
                        <select
                          value={draft.subjectId}
                          onChange={(e) => setDraft((c) => (c ? { ...c, subjectId: e.target.value } : c))}
                        >
                          {subjects.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="admin-field">
                        <span>Exam paper</span>
                        <select
                          value={draft.examId}
                          onChange={(e) => setDraft((c) => (c ? { ...c, examId: e.target.value } : c))}
                        >
                          <option value="">No paper</option>
                          {exams.map((ex) => (
                            <option key={ex.id} value={ex.id}>
                              {ex.year} {ex.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="admin-field">
                        <span>Correct answer</span>
                        <select
                          value={draft.correctAnswer}
                          onChange={(e) =>
                            setDraft((c) => (c ? { ...c, correctAnswer: e.target.value as AnswerLetter } : c))
                          }
                        >
                          <option value="A">A</option>
                          <option value="B">B</option>
                          <option value="C">C</option>
                          <option value="D">D</option>
                        </select>
                      </label>
                      <label className="admin-field">
                        <span>Difficulty</span>
                        <select
                          value={draft.difficulty}
                          onChange={(e) =>
                            setDraft((c) => (c ? { ...c, difficulty: e.target.value as Difficulty } : c))
                          }
                        >
                          <option value="easy">Easy</option>
                          <option value="medium">Medium</option>
                          <option value="hard">Hard</option>
                        </select>
                      </label>
                      <label className="admin-field">
                        <span>Topic</span>
                        <input
                          type="text"
                          value={draft.topicName}
                          placeholder="e.g. Fiscal Policy"
                          onChange={(e) => setDraft((c) => (c ? { ...c, topicName: e.target.value } : c))}
                        />
                      </label>
                      <label className="admin-field">
                        <span>Question #</span>
                        <input
                          type="number"
                          min={1}
                          value={draft.questionNumber}
                          onChange={(e) => setDraft((c) => (c ? { ...c, questionNumber: e.target.value } : c))}
                        />
                      </label>
                    </div>

                    <label className="admin-field">
                      <span>Question text</span>
                      <textarea
                        className="admin-json-textarea"
                        rows={3}
                        value={draft.questionText}
                        onChange={(e) => setDraft((c) => (c ? { ...c, questionText: e.target.value } : c))}
                      />
                    </label>

                    <div className="qedit-opts-form">
                      {(["A", "B", "C", "D"] as const).map((letter) => (
                        <label className="admin-field" key={letter}>
                          <span>
                            Option {letter} {draft.correctAnswer === letter ? "(Correct)" : ""}
                          </span>
                          <input
                            type="text"
                            value={draft.options[letter]}
                            onChange={(e) =>
                              setDraft((c) =>
                                c ? { ...c, options: { ...c.options, [letter]: e.target.value } } : c,
                              )
                            }
                          />
                        </label>
                      ))}
                    </div>

                    <label className="admin-field">
                      <span>Explanation (optional)</span>
                      <textarea
                        className="admin-json-textarea"
                        rows={2}
                        value={draft.explanation}
                        onChange={(e) => setDraft((c) => (c ? { ...c, explanation: e.target.value } : c))}
                      />
                    </label>

                    <div className="qedit-meta-grid">
                      <label className="admin-field admin-field-full">
                        <span>Image URL (optional, https://)</span>
                        <input
                          type="url"
                          placeholder="https://..."
                          value={draft.imageUrl}
                          onChange={(e) => setDraft((c) => (c ? { ...c, imageUrl: e.target.value } : c))}
                        />
                      </label>
                      <label className="admin-field admin-field-full">
                        <span>Source label (optional)</span>
                        <input
                          type="text"
                          placeholder="e.g. ESSLCE 2026 July"
                          value={draft.source}
                          onChange={(e) => setDraft((c) => (c ? { ...c, source: e.target.value } : c))}
                        />
                      </label>
                    </div>

                    {isValidPreviewUrl ? (
                      <div className="qedit-img-preview">
                        <Image src={trimmedPreviewUrl} alt="Preview" width={480} height={260} unoptimized className="qedit-thumb" />
                      </div>
                    ) : null}

                    <div className="admin-row-actions">
                      <button
                        type="button"
                        className="practice-primary-button"
                        disabled={savingId === q.id}
                        onClick={() => void saveEdit(q.id)}
                      >
                        {savingId === q.id ? "Saving…" : "Save changes"}
                      </button>
                      <button
                        type="button"
                        className="admin-action"
                        onClick={() => {
                          setEditingId(null);
                          setDraft(null);
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 ? (
        <div className="qedit-pagination">
          <button
            type="button"
            className="admin-action"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            ← Previous
          </button>
          <span>
            Page <strong>{page}</strong> of <strong>{totalPages}</strong>
          </span>
          <button
            type="button"
            className="admin-action"
            disabled={page >= totalPages || loading}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Next →
          </button>
        </div>
      ) : null}
    </section>
  );
}
