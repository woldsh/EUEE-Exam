"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { MathContent } from "@/components/practice/math-content";
import { useLanguage } from "@/components/providers/language-provider";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { formatTimerSeconds } from "@/lib/exams";
import { FREE_QUESTION_LIMIT } from "@/lib/subscriptions";
import {
  cacheExamState,
  cacheQuestions,
  readCachedExamState,
  readCachedQuestions,
} from "@/lib/offline/db";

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

type ExamResponse = {
  questions?: ExamQuestion[];
  totalQuestions?: number;
  freeLimit?: number;
  durationMinutes?: number;
  hasFullAccess?: boolean;
  locked?: boolean;
  isTruncated?: boolean;
  error?: string;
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
  const { t } = useLanguage();
  const [questions, setQuestions] = useState<ExamQuestion[]>([]);
  const [totalQuestions, setTotalQuestions] = useState(0);
  const [freeLimit, setFreeLimit] = useState(FREE_QUESTION_LIMIT);
  const [hasFullAccess, setHasFullAccess] = useState(false);
  const [isPaperLocked, setIsPaperLocked] = useState(false);
  const [isTruncated, setIsTruncated] = useState(false);

  const [answersLoaded, setAnswersLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingAnswers, setLoadingAnswers] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [mode, setMode] = useState<ViewMode>("exam");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, AnswerLetter>>({});
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [showGrid, setShowGrid] = useState(false);
  const [showPaywall, setShowPaywall] = useState(false);
  const [finished, setFinished] = useState(false);

  const [defaultDurationMinutes, setDefaultDurationMinutes] = useState(180);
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
        const body = (await response.json()) as ExamResponse;
        if (!response.ok) throw new Error(body.error ?? "Questions could not be loaded.");
        if (!active) return;
        await cacheQuestions(buildQuery(false), body);
        setQuestions(body.questions ?? []);
        setTotalQuestions(body.totalQuestions ?? body.questions?.length ?? 0);
        setFreeLimit(body.freeLimit ?? FREE_QUESTION_LIMIT);
        if (typeof body.durationMinutes === "number" && body.durationMinutes > 0) {
          setDefaultDurationMinutes(body.durationMinutes);
          setSecondsLeft(body.durationMinutes * 60);
        }
        setHasFullAccess(Boolean(body.hasFullAccess));
        setIsPaperLocked(Boolean(body.locked));
        setIsTruncated(Boolean(body.isTruncated));
      } catch (caught) {
        if (active) {
          try {
            const cached = await readCachedQuestions<ExamResponse>(buildQuery(false));
            if (cached) {
              setQuestions(cached.questions ?? []);
              setTotalQuestions(cached.totalQuestions ?? cached.questions?.length ?? 0);
              setFreeLimit(cached.freeLimit ?? FREE_QUESTION_LIMIT);
              if (typeof cached.durationMinutes === "number") setSecondsLeft(cached.durationMinutes * 60);
              setHasFullAccess(Boolean(cached.hasFullAccess));
              setIsPaperLocked(Boolean(cached.locked));
              setIsTruncated(Boolean(cached.isTruncated));
              setError(null);
            } else {
              setError(caught instanceof Error ? caught.message : "Questions could not be loaded.");
            }
          } catch {
            setError(caught instanceof Error ? caught.message : "Questions could not be loaded.");
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [buildQuery]);

  useEffect(() => {
    let active = true;
    void readCachedExamState<{
      selectedAnswers: Record<string, AnswerLetter>;
      revealedIds: Record<string, boolean>;
      flagged: Record<string, boolean>;
      currentIndex: number;
      secondsLeft: number;
    }>(buildQuery(false)).then((state) => {
      if (!active || !state) return;
      setSelectedAnswers(state.selectedAnswers);
      setRevealedIds(state.revealedIds);
      setFlagged(state.flagged);
      setCurrentIndex(state.currentIndex);
      setSecondsLeft(state.secondsLeft);
    });
    return () => {
      active = false;
    };
  }, [buildQuery]);

  useEffect(() => {
    void cacheExamState(buildQuery(false), {
      selectedAnswers,
      revealedIds,
      flagged,
      currentIndex,
      secondsLeft,
    });
  }, [buildQuery, selectedAnswers, revealedIds, flagged, currentIndex, secondsLeft]);

  useEffect(() => {
    if (loading || timerPaused || finished || showPaywall || isPaperLocked || mode === "answers") return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [loading, timerPaused, finished, showPaywall, isPaperLocked, mode]);

  async function ensureAnswersLoaded(): Promise<ExamQuestion[] | null> {
    if (answersLoaded) return questions;
    setLoadingAnswers(true);
    setError(null);
    try {
      const response = await fetch(`/api/exams/questions?${buildQuery(true)}`, { cache: "no-store" });
      const body = (await response.json()) as ExamResponse;
      if (!response.ok || !body.questions) throw new Error(body.error ?? "Answers could not be loaded.");
      await cacheQuestions(buildQuery(true), body);
      setQuestions(body.questions);
      setAnswersLoaded(true);
      return body.questions;
    } catch (caught) {
      try {
        const cached = await readCachedQuestions<ExamResponse>(buildQuery(true));
        if (cached?.questions) {
          setQuestions(cached.questions);
          setAnswersLoaded(true);
          return cached.questions;
        }
      } catch {
        // Continue to the error state below.
      }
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

  async function handleToggleShowAnswer(questionId: string) {
    if (revealedIds[questionId]) {
      setRevealedIds((prev) => ({ ...prev, [questionId]: false }));
      return;
    }
    const loaded = await ensureAnswersLoaded();
    if (!loaded) return;
    setRevealedIds((prev) => ({ ...prev, [questionId]: true }));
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
  const subscribeHref = `/subscribe?course=${encodeURIComponent(courseSlug)}${
    streamParam ? `&stream=${encodeURIComponent(streamParam)}` : ""
  }`;

  if (loading) {
    return (
      <div className="exam-screen-shell">
        <LoadingState label={t("Loading exam questions…")} />
      </div>
    );
  }

  if (error && !questions.length && !isPaperLocked) {
    return (
      <div className="exam-screen-shell">
        <ErrorState message={error} />
      </div>
    );
  }

  if (isPaperLocked || showPaywall) {
    return (
      <div className="exam-screen-shell">
        <section className="exam-paywall-card" role="dialog" aria-label={t("Unlock Full Access!")}>
          <span className="exam-paywall-icon" aria-hidden="true">🔒</span>
          <h2>
            {isPaperLocked
              ? t("This exam is locked")
              : `You completed the first ${freeLimit} free questions!`}
          </h2>
          <p>
            {isPaperLocked
              ? `Upgrade to unlock all ${totalQuestions > 0 ? `${totalQuestions} questions in ` : ""}${examTitle} and every other exam paper.`
              : `Questions ${freeLimit + 1} to ${totalQuestions} are locked. Choose a plan and pay with Telebirr or CBE to unlock all full questions immediately after admin verification.`}
          </p>
          <Link href={subscribeHref} className="exam-start-btn exam-paywall-cta">
            {t("View Subscription Plans →")}
          </Link>
          {!isPaperLocked ? (
            <button
              type="button"
              className="exam-prev-btn"
              onClick={() => setShowPaywall(false)}
            >
              {t("Back to questions")} 1–{freeLimit}
            </button>
          ) : (
            <Link href={backHref} className="exam-prev-btn">
              {t("Back to exam list")}
            </Link>
          )}
        </section>
      </div>
    );
  }

  if (!questions.length) {
    return (
      <div className="exam-screen-shell">
        <EmptyState
          title={t("No questions in this exam yet")}
          message={`Upload questions for ${courseName} in the Admin dashboard to populate this exam.`}
        />
      </div>
    );
  }

  const currentQuestion = questions[currentIndex];
  const currentChoice = selectedAnswers[currentQuestion.id] ?? null;
  const isFlagged = Boolean(flagged[currentQuestion.id]);
  const isAnswerMode = mode === "answers";
  // In "With answers" mode:
  // - Before selecting a choice: no feedback, and no "Show answer" button yet.
  // - After selecting a choice: show Correct/Incorrect on options + "Show answer" button below.
  // - Clicking "Show answer" toggles the full answer & explanation box below.
  const showOptionFeedback = isAnswerMode && Boolean(currentChoice);
  const isExplanationOpen = isAnswerMode && Boolean(revealedIds[currentQuestion.id]);

  const imageIsHttps = currentQuestion.imageUrl
    ? (() => {
        try {
          return new URL(currentQuestion.imageUrl).protocol === "https:";
        } catch {
          return false;
        }
      })()
    : false;

  const displayedTotal = isTruncated ? totalQuestions : questions.length;
  const isAtFreeLimit = isTruncated && currentIndex === questions.length - 1;

  function clearCurrentChoice() {
    setSelectedAnswers((prev) => {
      const next = { ...prev };
      delete next[currentQuestion.id];
      return next;
    });
    setRevealedIds((prev) => ({ ...prev, [currentQuestion.id]: false }));
  }

  function handleAskGpt() {
    const promptLines = [
      `Please solve and explain this ${courseName} (${examTitle}) multiple-choice question step by step, clearly state the correct answer, and briefly explain why the other options are incorrect:`,
      "",
      `Question: ${currentQuestion.questionText}`,
      `A. ${currentQuestion.options.A}`,
      `B. ${currentQuestion.options.B}`,
      `C. ${currentQuestion.options.C}`,
      `D. ${currentQuestion.options.D}`,
    ];
    if (currentChoice) {
      promptLines.push("", `My selected choice: ${currentChoice}`);
    }
    const url = `https://chatgpt.com/?q=${encodeURIComponent(promptLines.join("\n"))}`;
    if (window.Telegram?.WebApp?.openLink) {
      window.Telegram.WebApp.openLink(url);
    } else {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }

  if (finished) {
    return (
      <div className="exam-screen-shell">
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
            {isTruncated ? (
              <Link href={subscribeHref} className="exam-next-btn is-upgrade-link">
                Unlock all {totalQuestions} questions →
              </Link>
            ) : null}
            <button
              type="button"
              className="exam-prev-btn"
              onClick={() => {
                setFinished(false);
                setSelectedAnswers({});
                setRevealedIds({});
                setMode("exam");
                setCurrentIndex(0);
                setSecondsLeft(defaultDurationMinutes * 60);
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
      {!hasFullAccess && isTruncated ? (
        <div className="exam-free-strip">
          <span>Free preview: first {freeLimit} of {totalQuestions} questions</span>
          <Link href={subscribeHref}>Unlock all →</Link>
        </div>
      ) : null}

      {/* Mode toggle + Timer + Flag + Question grid */}
      <div className="exam-controls-bar">
        <div className="exam-mode-toggle" role="tablist" aria-label={t("Exam mode")}>
          <button
            type="button"
            role="tab"
            aria-selected={!isAnswerMode}
            className={`exam-mode-btn${!isAnswerMode ? " active" : ""}`}
            onClick={() => void switchMode("exam")}
          >
            {t("Exam")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isAnswerMode}
            className={`exam-mode-btn${isAnswerMode ? " active" : ""}`}
            disabled={loadingAnswers}
            onClick={() => void switchMode("answers")}
          >
            {loadingAnswers ? t("Loading…") : t("With answers")}
          </button>
        </div>

        <button
          type="button"
          className={`exam-timer-pill${timerPaused ? " paused" : ""}`}
          onClick={() => setTimerPaused((paused) => !paused)}
          title={timerPaused ? t("Resume timer") : t("Pause timer")}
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
          aria-label={isFlagged ? t("Unflag question") : t("Flag question")}
          title={isFlagged ? t("Remove flag") : t("Flag for review")}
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
          aria-label={t("Open question navigator")}
          title={t("Question navigator")}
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
        <div className="exam-nav-panel" role="dialog" aria-label={t("Jump to question")}>
          <div className="exam-nav-panel-head">
            <strong>{t("Questions")} ({Object.keys(selectedAnswers).length}/{displayedTotal} {t("answered")})</strong>
            <button type="button" className="ref-search-clear" onClick={() => setShowGrid(false)} aria-label={t("Close navigator")}>×</button>
          </div>
          <div className="exam-nav-grid">
            {Array.from({ length: displayedTotal }).map((_, index) => {
              const q = questions[index];
              const isLockedCell = !q;
              const answered = q ? Boolean(selectedAnswers[q.id]) : false;
              const isCurr = index === currentIndex;
              const isFlg = q ? Boolean(flagged[q.id]) : false;
              return (
                <button
                  type="button"
                  key={q?.id ?? `locked-${index}`}
                  className={`exam-nav-cell${isLockedCell ? " locked" : ""}${isCurr ? " current" : ""}${answered ? " answered" : ""}${isFlg ? " flagged" : ""}`}
                  onClick={() => {
                    if (isLockedCell) {
                      setShowGrid(false);
                      setShowPaywall(true);
                      return;
                    }
                    setCurrentIndex(index);
                    setShowGrid(false);
                  }}
                >
                  {isLockedCell ? "🔒" : index + 1}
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
            {t("Question")} {currentIndex + 1} {t("of")} {displayedTotal}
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

        <div className="exam-options-list" role="radiogroup" aria-label={t("Answer options")}>
          {(["A", "B", "C", "D"] as const).map((letter) => {
            const isSelected = currentChoice === letter;
            const isCorrect = showOptionFeedback && currentQuestion.correctAnswer === letter;
            const isWrongSelected =
              showOptionFeedback && isSelected && currentQuestion.correctAnswer !== letter;

            return (
              <button
                type="button"
                role="radio"
                aria-checked={isSelected}
                key={letter}
                className={`exam-option-card${isSelected && !showOptionFeedback ? " selected" : ""}${isCorrect ? " correct" : ""}${isWrongSelected ? " wrong" : ""}`}
                onClick={() => {
                  setSelectedAnswers((prev) => ({ ...prev, [currentQuestion.id]: letter }));
                }}
              >
                <span className="exam-option-radio" aria-hidden="true" />
                <span className="exam-option-letter">{letter.toLowerCase()}.</span>
                <span className="exam-option-text">
                  <MathContent content={currentQuestion.options[letter]} />
                </span>
                {isCorrect ? (
                  <span className="exam-option-status is-correct" aria-label={t("Correct answer")}>✓</span>
                ) : isWrongSelected ? (
                  <span className="exam-option-status is-wrong" aria-label={t("Incorrect selection")}>✗</span>
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Clear choice + Ask GPT for details + Show answer */}
        <div className="exam-question-tools">
          {currentChoice ? (
            <button
              type="button"
              className="exam-clear-choice-btn"
              onClick={clearCurrentChoice}
            >
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <path d="M3 3v5h5" />
              </svg>
              {t("Clear my choice")}
            </button>
          ) : null}

          <button
            type="button"
            className="exam-ask-gpt-btn"
            onClick={handleAskGpt}
          >
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
              <polyline points="15 3 21 3 21 9" />
              <line x1="10" y1="14" x2="21" y2="3" />
            </svg>
            {t("Ask GPT for details")}
          </button>

          {isAnswerMode && currentChoice ? (
            <button
              type="button"
              className={`exam-show-answer-btn${isExplanationOpen ? " is-open" : ""}`}
              disabled={loadingAnswers}
              onClick={() => void handleToggleShowAnswer(currentQuestion.id)}
            >
              {loadingAnswers
                ? t("Loading…")
                : isExplanationOpen
                  ? t("Hide answer")
                  : t("Show answer")}
            </button>
          ) : null}
        </div>

        {isExplanationOpen && currentQuestion.correctAnswer ? (
          <div
            className={`exam-answer-box${
              currentChoice
                ? currentChoice === currentQuestion.correctAnswer
                  ? " is-correct"
                  : " is-wrong"
                : ""
            }`}
            role="status"
          >
            <strong>
              {currentChoice
                ? currentChoice === currentQuestion.correctAnswer
                  ? `✓ Correct! Answer: ${currentQuestion.correctAnswer}`
                  : `✗ Incorrect. Correct Answer: ${currentQuestion.correctAnswer}`
                : `Correct Answer: ${currentQuestion.correctAnswer}`}
            </strong>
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
          ← {t("Previous")}
        </button>

        {currentIndex < questions.length - 1 ? (
          <button
            type="button"
            className="exam-next-btn"
            onClick={() => setCurrentIndex((idx) => idx + 1)}
          >
            {t("Next question →")}
          </button>
        ) : isAtFreeLimit ? (
          <button
            type="button"
            className="exam-next-btn is-upgrade-link"
            onClick={() => setShowPaywall(true)}
          >
            {t("Unlock")} Q{freeLimit + 1}+ →
          </button>
        ) : !isAnswerMode ? (
          <button
            type="button"
            className="exam-next-btn is-finish"
            disabled={loadingAnswers}
            onClick={() => void handleFinishExam()}
          >
            {loadingAnswers ? t("Scoring…") : t("Finish exam ✓")}
          </button>
        ) : (
          <Link href={backHref} className="exam-next-btn">
            {t("Done")} ✓
          </Link>
        )}
      </div>
    </div>
  );
}
