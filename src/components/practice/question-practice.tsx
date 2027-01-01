"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { ErrorState, LoadingState } from "@/components/ui/states";
import type { Database } from "@/lib/supabase/database.types";
import { MathContent } from "@/components/practice/math-content";
import { useLanguage } from "@/components/providers/language-provider";
import {
  cachePracticeSession,
  enqueueSync,
  readPracticeSession,
  type SyncOperation,
} from "@/lib/offline/db";

type Answer = "A" | "B" | "C" | "D";
type Question = {
  id: string;
  questionText: string;
  imageUrl: string | null;
  difficulty: Database["public"]["Tables"]["questions"]["Row"]["difficulty"];
  source: string | null;
  questionNumber: number | null;
  options: Record<Answer, string>;
  selectedAnswer: Answer | null;
  feedback: { isCorrect: boolean; correctAnswer: Answer; explanation: string | null } | null;
};
type PracticeSession = { attemptId: string; startedAt: string; questions: Question[] };

async function responseBody<T>(response: Response): Promise<T & { error?: string }> {
  try {
    return await response.json() as T & { error?: string };
  } catch {
    throw new Error("The practice service returned an invalid response.");
  }
}

export function QuestionPractice({ subjectSlug, subjectName, questionTotal }: { subjectSlug: string; subjectName: string; questionTotal: number }) {
  const { t } = useLanguage();
  const [questionCount, setQuestionCount] = useState(10);
  const [session, setSession] = useState<PracticeSession | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const questionCountChoices = [10, 20, 50].filter((count, index, choices) =>
    index === 0 || Math.min(count, questionTotal) !== Math.min(choices[index - 1], questionTotal),
  );

  useEffect(() => {
    let active = true;
    async function loadSession() {
      try {
        const response = await fetch(`/api/practice/sessions?subject_slug=${encodeURIComponent(subjectSlug)}`, { cache: "no-store" });
        const body = await responseBody<{ session: PracticeSession | null }>(response);
        if (!response.ok) throw new Error(body.error ?? "Practice could not be loaded.");
        if (body.session) {
          await cachePracticeSession(subjectSlug, body.session);
        }
        if (active && body.session) setSession(body.session);
      } catch (caught) {
        try {
          const cached = await readPracticeSession(subjectSlug) as PracticeSession | null;
          if (active && cached) {
            setSession(cached);
            setError(null);
          } else if (active) {
            setError(caught instanceof Error ? caught.message : "Practice could not be loaded.");
          }
        } catch {
          if (active) setError(caught instanceof Error ? caught.message : "Practice could not be loaded.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadSession();
    return () => { active = false; };
  }, [subjectSlug]);

  async function startPractice() {
    setError(null);
    setLoading(true);
    setFinished(false);
    try {
      const startResponse = await fetch("/api/practice/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subjectSlug, questionCount }),
      });
      const startBody = await responseBody<{ attemptId?: string }>(startResponse);
      if (!startResponse.ok) throw new Error(startBody.error ?? "Practice could not be started.");
      const response = await fetch(`/api/practice/sessions?subject_slug=${encodeURIComponent(subjectSlug)}`, { cache: "no-store" });
      const body = await responseBody<{ session: PracticeSession | null }>(response);
      if (!response.ok || !body.session || body.session.attemptId !== startBody.attemptId) {
        throw new Error(body.error ?? "The new practice session could not be loaded.");
      }
      await cachePracticeSession(subjectSlug, body.session);
      setCurrentIndex(0);
      setSession(body.session);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Practice could not be started.");
    } finally {
      setLoading(false);
    }
  }

  async function chooseAnswer(answer: Answer) {
    if (!session) return;
    const question = session.questions[currentIndex];
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/practice/sessions/${session.attemptId}/answers/${question.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ selectedAnswer: answer }),
      });
      const body = await responseBody<{ selectedAnswer: Answer; feedback: Question["feedback"] }>(response);
      if (!response.ok || !body.feedback) throw new Error(body.error ?? "Your answer could not be saved.");
      setSession((current) => {
        if (!current) return current;
        const next = {
        ...current,
        questions: current.questions.map((item) => item.id === question.id
          ? { ...item, selectedAnswer: body.selectedAnswer, feedback: body.feedback }
          : item),
        };
        void cachePracticeSession(subjectSlug, next);
        return next;
      });
    } catch (caught) {
      if (!navigator.onLine) {
        const operation: SyncOperation = {
          id: crypto.randomUUID(),
          type: "practice-answer",
          createdAt: new Date().toISOString(),
          attemptId: session.attemptId,
          questionId: question.id,
          selectedAnswer: answer,
        };
        await enqueueSync(operation);
        setSession((current) => {
          if (!current) return current;
          const next = {
            ...current,
            questions: current.questions.map((item) => item.id === question.id
              ? { ...item, selectedAnswer: answer, feedback: null }
              : item),
          };
          void cachePracticeSession(subjectSlug, next);
          return next;
        });
        setError("Answer saved offline. It will sync when you reconnect.");
      } else {
        setError(caught instanceof Error ? caught.message : "Your answer could not be saved.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function finishPractice() {
    if (!session) return;
    setFinishing(true);
    setError(null);
    try {
      const response = await fetch(`/api/practice/sessions/${session.attemptId}/complete`, { method: "POST" });
      const body = await responseBody<{ completed?: boolean }>(response);
      if (!response.ok) throw new Error(body.error ?? "Practice could not be finished.");
      setFinished(true);
      setSession(null);
    } catch (caught) {
      if (!navigator.onLine) {
        const operation: SyncOperation = {
          id: crypto.randomUUID(),
          type: "practice-complete",
          createdAt: new Date().toISOString(),
          attemptId: session.attemptId,
        };
        await enqueueSync(operation);
        setFinished(true);
        setSession(null);
        setError("Practice completion saved offline. It will sync when you reconnect.");
      } else {
        setError(caught instanceof Error ? caught.message : "Practice could not be finished.");
      }
    } finally {
      setFinishing(false);
    }
  }

  if (loading) return <LoadingState label="Loading your practice session…" />;
  if (!session || finished) {
    return (
      <section className="practice-start">
        {finished ? (
          <div className="practice-complete" role="status">
            <span className="eyebrow">{t("SESSION COMPLETE")}</span>
            <h2>{t("Nice work.")}</h2>
            <p>{t("Your answers have been saved. Start another randomized set whenever you’re ready.")}</p>
          </div>
        ) : (
          <>
            <p className="practice-intro-copy">Practice questions from {subjectName} in a randomized order. Your answers are saved as you go, and explanations appear after each answer.</p>
            <label className="practice-count">{t("Questions per session")}
              <select value={questionCount} onChange={(event) => setQuestionCount(Number(event.target.value))}>
                {questionCountChoices.map((count) => <option key={count} value={count}>{Math.min(count, questionTotal)} questions</option>)}
              </select>
            </label>
          </>
        )}
        {error ? <ErrorState message={error} /> : null}
        <button className="practice-primary-button" type="button" onClick={() => void startPractice()}>
          {finished ? t("Start another practice") : t("Start practice")}
        </button>
      </section>
    );
  }

  const question = session.questions[currentIndex];
  if (!question) return <ErrorState message="This practice session has no available questions." />;
  const answeredCount = session.questions.filter((item) => item.selectedAnswer !== null).length;

  return (
    <section className="practice-session" aria-label={t("Question practice")}>
      <div className="practice-session-heading">
        <div><p className="eyebrow">{subjectName.toUpperCase()} · {t("Practice")}</p><h2>{t("Question")} {currentIndex + 1} <span>{t("of")} {session.questions.length}</span></h2></div>
        <span className="practice-progress">{answeredCount} {t("answered")}</span>
      </div>
      <div className="practice-progress-track" role="progressbar" aria-valuenow={answeredCount} aria-valuemin={0} aria-valuemax={session.questions.length}><span style={{ width: `${(answeredCount / session.questions.length) * 100}%` }} /></div>
      <nav className="practice-question-nav" aria-label={t("Choose a question")}>
        {session.questions.map((item, index) => (
          <button
            type="button"
            className={`${index === currentIndex ? "current " : ""}${item.selectedAnswer ? "answered" : ""}`}
            aria-label={`${t("Question")} ${index + 1}${item.selectedAnswer ? `, ${t("answered")}` : `, ${t("unanswered")}`}`}
            aria-current={index === currentIndex ? "step" : undefined}
            key={item.id}
            onClick={() => setCurrentIndex(index)}
          >{index + 1}</button>
        ))}
      </nav>
      <article className="practice-question-card">
        <p className="practice-question-caption">{subjectName}</p>
        <div className="practice-question-meta"><span>{question.difficulty}</span>{question.questionNumber ? <span>Paper question {question.questionNumber}</span> : null}</div>
        <div className="practice-question-text"><MathContent content={question.questionText} /></div>
        {question.imageUrl ? <Image className="practice-question-image" src={question.imageUrl} alt="Question illustration" width={1200} height={800} unoptimized /> : null}
        <div className="practice-options" role="group" aria-label={t("Answer choices")}>
          {(["A", "B", "C", "D"] as const).map((answer) => {
            const isCorrect = question.feedback?.correctAnswer === answer;
            const isSelectedWrong = question.selectedAnswer === answer && question.feedback && !question.feedback.isCorrect;
            return (
              <button
                type="button"
                key={answer}
                className={`practice-option${question.selectedAnswer === answer ? " selected" : ""}${isCorrect && question.feedback ? " correct" : ""}${isSelectedWrong ? " incorrect" : ""}`}
                disabled={saving}
                onClick={() => void chooseAnswer(answer)}
              >
                <span className="practice-option-letter">{answer}</span><span className="practice-option-copy"><MathContent content={question.options[answer]} /></span>
                {isCorrect && question.feedback ? <span className="practice-option-mark" aria-label={t("Correct answer")}>✓</span> : null}
              </button>
            );
          })}
        </div>
        {question.feedback ? (
          <div className={`practice-feedback ${question.feedback.isCorrect ? "is-correct" : "is-incorrect"}`} role="status">
            <strong>{question.feedback.isCorrect ? t("Correct!") : `${t("Not quite. The correct answer is")} ${question.feedback.correctAnswer}.`}</strong>
            {question.feedback.explanation ? <div className="practice-explanation"><MathContent content={question.feedback.explanation} /></div> : null}
          </div>
        ) : null}
      </article>
      {error ? <ErrorState message={error} /> : null}
      <div className="practice-controls">
        <button type="button" className="practice-secondary-button" disabled={currentIndex === 0 || saving} onClick={() => setCurrentIndex((index) => index - 1)}>← {t("Previous")}</button>
        {currentIndex < session.questions.length - 1 ? (
          <button type="button" className="practice-primary-button" disabled={saving} onClick={() => setCurrentIndex((index) => index + 1)}>{t("Next question →")}</button>
        ) : (
          <button type="button" className="practice-primary-button" disabled={saving || finishing} onClick={() => void finishPractice()}>{finishing ? t("Finishing…") : t("Finish practice")}</button>
        )}
      </div>
    </section>
  );
}
