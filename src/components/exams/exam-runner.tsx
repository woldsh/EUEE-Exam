"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { MathContent } from "@/components/practice/math-content";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { formatTimerSeconds } from "@/lib/exams";

type AnswerLetter = "A" | "B" | "C" | "D";
type ViewMode = "exam" | "answers";

type ExamQuestion = {
  id: string;
  questionText: string;
  options: Record<AnswerLetter, string>;
  imageUrl: string | null;
  difficulty: "easy" | "medium" | "hard";
  source: string | null;
  questionNumber: number | null;
  topicName: string | null;
  correctAnswer?: AnswerLetter | null;
  explanation?: string | null;
};

export function ExamRunner({
  courseSlug,
  courseName,
  examTitle,
  examId,
  source,
  topicId,
  streamParam,
}: {
  courseSlug: string;
  courseName: string;
  examTitle: string;
  examId: string | null;
  source: string | null;
  topicId: string | null;
  streamParam: string | null;
}) {
  const [questions, setQuestions] = useState<ExamQuestion[]>([]);
  const [answersLoaded, setAnswersLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingAnswers, setLoadingAnswers] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [mode, setMode] = useState<ViewMode>("exam");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, AnswerLetter>>({});
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [showGrid, setShowGrid] = useState(false);
  const [finished, setFinished] = useState(false);

  // Default 3-hour timer (matching official exam screenshot).
  const [secondsLeft, setSecondsLeft] = useState(3 * 60 * 60);
  const [timerPaused, setTimerPaused] = useState(false);

  const buildQuery = useCallback(
    (includeAnswers: boolean) => {
      const params = new URLSearchParams({ subject_slug: courseSlug });
      if (examId) params.set("exam_id", examId);
      else if (source) params.set("source", source);
      else if (topicId) params.set("topic_id", topicId);
      if (includeAnswers) params.set("include_answers", "true");
      return params.toString();
    },
    [courseSlug, examId, source, topicId],
  );

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch(`/api/exams/questions?${buildQuery(false)}`, { cache: "no-store" });
        const body = (await response.json()) as { questions?: ExamQuestion[]; error?: string };
        if (!response.ok) throw new Error(body.error ?? "Questions could not be loaded.");
        if (active) setQuestions(body.questions ?? []);
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : "Questions could not be loaded.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [buildQuery]);

  // Countdown tick in Exam mode.
  useEffect(() => {
    if (loading || timerPaused || finished || mode === "answers") return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [loading, timerPaused, finished, mode]);

  async function ensureAnswersLoaded(): Promise<ExamQuestion[] | null> {
    if (answersLoaded) return questions;
    setLoadingAnswers(true);
    setError(null);
    try {
      const response = await fetch(`/api/exams/questions?${buildQuery(true)}`, { cache: "no-store" });
      const body = (await response.json()) as { questions?: ExamQuestion[]; error?: string };
      if (!response.ok || !body.questions) throw new Error(body.error ?? "Answers could not be loaded.");
      setQuestions(body.questions);
      setAnswersLoaded(true);
      return body.questions;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Answers could not be loaded.");
      return null;
    } finally {
      setLoadingAnswers(false);
    }
  }

  async function switchMode(nextMode: ViewMode) {
    if (nextMode === "answers") {
      const loaded = await ensureAnswersLoaded();
      if (!loaded) return;
      setMode("answers");
    } else {
      setMode("exam");
    }
  }

  async function handleFinishExam() {
    const loaded = await ensureAnswersLoaded();
    if (!loaded) return;
    setFinished(true);
    setShowGrid(false);
  }

  const score = useMemo(() => {
    if (!answersLoaded) return { correct: 0, wrong: 0, unanswered: questions.length, percent: 0 };
    let correct = 0;
    let wrong = 0;
    for (const q of questions) {
      const choice = selectedAnswers[q.id];
      if (!choice) continue;
      if (choice === q.correctAnswer) correct += 1;
      else wrong += 1;
    }
    const unanswered = questions.length - correct - wrong;
    const percent = questions.length > 0 ? Math.round((correct / questions.length) * 100) : 0;
    return { correct, wrong, unanswered, percent };
  }, [answersLoaded, questions, selectedAnswers]);

  const backHref = streamParam
    ? `/subjects/${courseSlug}/exams?stream=${encodeURIComponent(streamParam)}`
    : `/subjects/${courseSlug}/exams`;

  if (loading) {
    return (
      <div className="exam-screen-shell">
        <LoadingState label="Loading exam questions…" />
      </div>
    );
  }

  if (error && !questions.length) {
    return (
      <div className="exam-screen-shell">
        <header className="exam-topbar">
          <Link href={backHref} className="exam-back-btn">← Back</Link>
          <h1 className="exam-topbar-title">{examTitle}</h1>
        </header>
        <ErrorState message={error} />
      </div>
    );
  }

  if (!questions.length) {
    return (
      <div className="exam-screen-shell">
        <header className="exam-topbar">
          <Link href={backHref} className="exam-back-btn">← Back</Link>
          <h1 className="exam-topbar-title">{examTitle}</h1>
        </header>
        <EmptyState
          title="No questions in this exam yet"
          message={`Upload questions for ${courseName} in the Admin dashboard to populate this exam.`}
        />
      </div>
    );
  }

  const currentQuestion = questions[currentIndex];
  const currentChoice = selectedAnswers[currentQuestion.id] ?? null;
  const isFlagged = Boolean(flagged[currentQuestion.id]);
  const showAnswers = mode === "answers";
  const imageIsHttps = currentQuestion.imageUrl
    ? (() => {
        try {
          return new URL(currentQuestion.imageUrl).protocol === "https:";
        } catch {
          return false;
        }
      })()
    : false;

  if (finished) {
    return (
      <div className="exam-screen-shell">
        <header className="exam-topbar">
          <Link href={backHref} className="exam-back-btn">← Back</Link>
          <h1 className="exam-topbar-title">{examTitle}</h1>
        </header>
        <section className="exam-result-card" role="status">
          <p className="eyebrow">EXAM COMPLETED</p>
          <h2>{score.percent}% Score</h2>
          <p className="exam-result-sub">
            {score.correct} correct · {score.wrong} wrong · {score.unanswered} unanswered (out of {questions.length})
          </p>
          <div className="exam-result-actions">
            <button
              type="button"
              className="exam-next-btn"
              onClick={() => {
                setFinished(false);
                setMode("answers");
                setCurrentIndex(0);
              }}
            >
              Review with answers →
            </button>
            <button
              type="button"
              className="exam-prev-btn"
              onClick={() => {
                setFinished(false);
                setSelectedAnswers({});
                setMode("exam");
                setCurrentIndex(0);
                setSecondsLeft(3 * 60 * 60);
              }}
            >
              Retake exam
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="exam-screen-shell exam-runner-shell">
      <header className="exam-topbar">
        <Link href={backHref} className="exam-back-btn">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
          Back
        </Link>
        <h1 className="exam-topbar-title">{examTitle}</h1>
      </header>

      {/* Mode toggle + Timer + Flag + Question grid */}
      <div className="exam-controls-bar">
        <div className="exam-mode-toggle" role="tablist" aria-label="Exam mode">
          <button
            type="button"
            role="tab"
            aria-selected={!showAnswers}
            className={`exam-mode-btn${!showAnswers ? " active" : ""}`}
            onClick={() => void switchMode("exam")}
          >
            Exam
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={showAnswers}
            className={`exam-mode-btn${showAnswers ? " active" : ""}`}
            disabled={loadingAnswers}
            onClick={() => void switchMode("answers")}
          >
            {loadingAnswers ? "Loading…" : "With answers"}
          </button>
        </div>

        <button
          type="button"
          className={`exam-timer-pill${timerPaused ? " paused" : ""}`}
          onClick={() => setTimerPaused((paused) => !paused)}
          title={timerPaused ? "Resume timer" : "Pause timer"}
        >
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </svg>
          <span>{formatTimerSeconds(secondsLeft)}</span>
        </button>

        <button
          type="button"
          className={`exam-icon-btn${isFlagged ? " flagged" : ""}`}
          onClick={() =>
            setFlagged((prev) => ({ ...prev, [currentQuestion.id]: !prev[currentQuestion.id] }))
          }
          aria-label={isFlagged ? "Unflag question" : "Flag question"}
          title={isFlagged ? "Remove flag" : "Flag for review"}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill={isFlagged ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
            <line x1="4" y1="22" x2="4" y2="15" />
          </svg>
        </button>

        <button
          type="button"
          className="exam-grid-btn"
          onClick={() => setShowGrid((open) => !open)}
          aria-label="Open question navigator"
          title="Question navigator"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="7" height="7" rx="1.5" />
            <rect x="14" y="3" width="7" height="7" rx="1.5" />
            <rect x="14" y="14" width="7" height="7" rx="1.5" />
            <rect x="3" y="14" width="7" height="7" rx="1.5" />
          </svg>
        </button>
      </div>

      {/* Question navigator grid popup */}
      {showGrid ? (
        <div className="exam-nav-panel" role="dialog" aria-label="Jump to question">
          <div className="exam-nav-panel-head">
            <strong>Questions ({Object.keys(selectedAnswers).length}/{questions.length} answered)</strong>
            <button type="button" className="ref-search-clear" onClick={() => setShowGrid(false)} aria-label="Close navigator">×</button>
          </div>
          <div className="exam-nav-grid">
            {questions.map((q, index) => {
              const answered = Boolean(selectedAnswers[q.id]);
              const isCurr = index === currentIndex;
              const isFlg = Boolean(flagged[q.id]);
              return (
                <button
                  type="button"
                  key={q.id}
                  className={`exam-nav-cell${isCurr ? " current" : ""}${answered ? " answered" : ""}${isFlg ? " flagged" : ""}`}
                  onClick={() => {
                    setCurrentIndex(index);
                    setShowGrid(false);
                  }}
                >
                  {index + 1}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Question Card */}
      <article className="exam-question-card">
        <div className="exam-question-badges">
          <span className="exam-q-badge-primary">
            Question {currentIndex + 1} of {questions.length}
          </span>
          <span className="exam-q-badge-year">{examTitle}</span>
          {currentQuestion.topicName ? (
            <span className="exam-q-badge-year">{currentQuestion.topicName}</span>
          ) : null}
        </div>

        <div className="exam-question-text">
          <MathContent content={currentQuestion.questionText} />
        </div>

        {imageIsHttps && currentQuestion.imageUrl ? (
          <Image
            className="practice-question-image"
            src={currentQuestion.imageUrl}
            alt="Question illustration"
            width={1200}
            height={800}
            unoptimized
          />
        ) : null}

        <div className="exam-options-list" role="radiogroup" aria-label="Answer options">
          {(["A", "B", "C", "D"] as const).map((letter) => {
            const isSelected = currentChoice === letter;
            const isCorrect = showAnswers && currentQuestion.correctAnswer === letter;
            const isWrongSelected =
              showAnswers && isSelected && currentQuestion.correctAnswer !== letter;

            return (
              <button
                type="button"
                role="radio"
                aria-checked={isSelected}
                key={letter}
                className={`exam-option-card${isSelected && !showAnswers ? " selected" : ""}${isCorrect ? " correct" : ""}${isWrongSelected ? " wrong" : ""}`}
                onClick={() =>
                  setSelectedAnswers((prev) => ({ ...prev, [currentQuestion.id]: letter }))
                }
              >
                <span className="exam-option-radio" aria-hidden="true" />
                <span className="exam-option-letter">{letter.toLowerCase()}.</span>
                <span className="exam-option-text">
                  <MathContent content={currentQuestion.options[letter]} />
                </span>
                {isCorrect ? (
                  <span className="exam-option-status is-correct" aria-label="Correct answer">✓</span>
                ) : isWrongSelected ? (
                  <span className="exam-option-status is-wrong" aria-label="Incorrect selection">✗</span>
                ) : null}
              </button>
            );
          })}
        </div>

        {showAnswers && currentQuestion.correctAnswer ? (
          <div className="exam-answer-box" role="status">
            <strong>Correct Answer: {currentQuestion.correctAnswer}</strong>
            {currentQuestion.explanation ? (
              <div className="exam-answer-explanation">
                <MathContent content={currentQuestion.explanation} />
              </div>
            ) : null}
          </div>
        ) : null}
      </article>

      {error ? <ErrorState message={error} /> : null}

      {/* Bottom Prev / Next bar */}
      <div className="exam-bottom-nav">
        <button
          type="button"
          className="exam-prev-btn"
          disabled={currentIndex === 0}
          onClick={() => setCurrentIndex((idx) => idx - 1)}
        >
          ← Previous question
        </button>

        {currentIndex < questions.length - 1 ? (
          <button
            type="button"
            className="exam-next-btn"
            onClick={() => setCurrentIndex((idx) => idx + 1)}
          >
            Next question →
          </button>
        ) : !showAnswers ? (
          <button
            type="button"
            className="exam-next-btn is-finish"
            disabled={loadingAnswers}
            onClick={() => void handleFinishExam()}
          >
            {loadingAnswers ? "Scoring…" : "Finish exam ✓"}
          </button>
        ) : (
          <Link href={backHref} className="exam-next-btn">
            Done ✓
          </Link>
        )}
      </div>
    </div>
  );
}
