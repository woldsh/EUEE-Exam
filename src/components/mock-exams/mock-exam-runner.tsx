"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { MathContent } from "@/components/practice/math-content";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { formatTimerSeconds } from "@/lib/exams";

type MockQuestion = {
  id: string;
  questionText: string;
  options: Record<"A" | "B" | "C" | "D", string>;
  imageUrl: string | null;
  questionNumber: number | null;
};

type LeaderboardEntry = {
  rank: number;
  percentile: number;
  displayName: string;
  username: string | null;
  isMe: boolean;
  score: number;
  totalQuestions: number;
  accuracyPct: number;
  durationSeconds: number;
};

type MockEventPayload = {
  event: {
    id: string;
    title: string;
    description: string | null;
    subjectName: string;
    startsAt: string;
    endsAt: string;
    durationMinutes: number;
    status: "upcoming" | "live" | "ended";
    participantsCount: number;
    submitted: boolean;
  };
  questions: MockQuestion[];
  leaderboard: LeaderboardEntry[];
  myResult?: {
    score: number;
    totalQuestions: number;
    accuracyPct: number;
    durationSeconds: number;
    rank: number;
    percentile: number;
  } | null;
  error?: string;
};

export function MockExamRunner({ eventId }: { eventId: string }) {
  const [data, setData] = useState<MockEventPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, "A" | "B" | "C" | "D">>({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [startedAtMs] = useState(() => Date.now());
  const [submitting, setSubmitting] = useState(false);
  const [submittedNotice, setSubmittedNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetch(`/api/mock-exams/${eventId}`, { cache: "no-store" })
      .then(async (res) => {
        const body = (await res.json()) as MockEventPayload;
        if (!res.ok) throw new Error(body.error ?? "Mock exam could not be loaded.");
        return body;
      })
      .then((body) => {
        if (!active) return;
        setData(body);
        setSecondsLeft(body.event.durationMinutes * 60);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load mock exam.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [eventId]);

  useEffect(() => {
    if (!data || data.event.status !== "live" || data.event.submitted || submittedNotice) return;
    if (secondsLeft <= 0) return;
    const t = window.setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(t);
  }, [data, secondsLeft, submittedNotice]);

  async function submitExam() {
    if (!data || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const durationSeconds = Math.max(1, Math.round((Date.now() - startedAtMs) / 1000));
      const res = await fetch(`/api/mock-exams/${eventId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers, durationSeconds }),
      });
      const body = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(body.error ?? "Submission failed.");
      setSubmittedNotice(
        body.message ?? "Submission saved! National ranking unlocks when the event window closes.",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit exam.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <LoadingState label="Loading mock exam…" />;
  if (error && !data) return <ErrorState message={error} />;
  if (!data) return null;

  const { event, questions, leaderboard, myResult } = data;
  const current = questions[index];

  return (
    <div className="exam-screen-shell">
      <header className="exam-topbar">
        <Link href="/mock-exams" className="exam-back-btn">
          ← Events
        </Link>
        <h1 className="exam-topbar-title">{event.title}</h1>
        {event.status === "live" && !event.submitted && !submittedNotice ? (
          <span className="exam-timer-pill">⏱ {formatTimerSeconds(secondsLeft)}</span>
        ) : null}
      </header>

      {event.status === "upcoming" ? (
        <section className="admin-panel mock-state-box">
          <p className="eyebrow">UPCOMING EVENT</p>
          <h2>{event.title}</h2>
          <p className="admin-panel-copy">
            Opens on <strong>{new Date(event.startsAt).toLocaleString()}</strong> · Duration:{" "}
            <strong>{event.durationMinutes} min</strong> · {event.participantsCount} ready.
          </p>
          <p className="admin-panel-copy">
            Results stay locked until <strong>{new Date(event.endsAt).toLocaleString()}</strong> so everyone competes fairly.
          </p>
        </section>
      ) : null}

      {event.status === "live" && (event.submitted || submittedNotice) ? (
        <section className="admin-panel mock-state-box">
          <p className="eyebrow">RESULTS LOCKED</p>
          <h2>✓ Submission recorded!</h2>
          <p className="admin-panel-copy">
            {submittedNotice ?? "You have already submitted this live mock exam."}
          </p>
          <p className="admin-panel-copy">
            National ranking and your percentile unlock automatically on{" "}
            <strong>{new Date(event.endsAt).toLocaleString()}</strong>.
          </p>
          <Link href="/mock-exams" className="sub-choose-btn">
            Back to events
          </Link>
        </section>
      ) : null}

      {event.status === "live" && !event.submitted && !submittedNotice && current ? (
        <section className="admin-panel mock-runner-box">
          <div className="mock-progress-row">
            <span className="admin-status active">
              Question {index + 1} of {questions.length}
            </span>
            <span className="admin-muted">
              {Object.keys(answers).length}/{questions.length} answered
            </span>
          </div>
          <div className="qedit-qtext" style={{ fontSize: "15.5px", margin: "10px 0 12px" }}>
            <MathContent content={current.questionText} />
          </div>
          {current.imageUrl ? (
            <Image
              src={current.imageUrl}
              alt="Question figure"
              width={640}
              height={380}
              unoptimized
              className="qedit-thumb"
            />
          ) : null}
          <div className="mock-options">
            {(["A", "B", "C", "D"] as const).map((letter) => {
              const selected = answers[current.id] === letter;
              return (
                <button
                  type="button"
                  key={letter}
                  className={`mock-option-btn${selected ? " selected" : ""}`}
                  onClick={() => setAnswers((curr) => ({ ...curr, [current.id]: letter }))}
                >
                  <strong>{letter.toLowerCase()}.</strong>
                  <span><MathContent content={current.options[letter]} /></span>
                </button>
              );
            })}
          </div>
          {error ? <p className="admin-notice is-error">{error}</p> : null}
          <div className="mock-nav-row">
            <button
              type="button"
              className="admin-action"
              disabled={index === 0}
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
            >
              ← Previous
            </button>
            {index < questions.length - 1 ? (
              <button
                type="button"
                className="practice-primary-button"
                onClick={() => setIndex((i) => Math.min(questions.length - 1, i + 1))}
              >
                Next question →
              </button>
            ) : (
              <button
                type="button"
                className="practice-primary-button"
                disabled={submitting}
                onClick={() => void submitExam()}
              >
                {submitting ? "Submitting…" : "Finish & Lock Answers"}
              </button>
            )}
          </div>
        </section>
      ) : null}

      {event.status === "ended" ? (
        <section className="admin-panel mock-state-box">
          <div className="admin-panel-heading">
            <div>
              <p className="eyebrow">NATIONAL LEADERBOARD</p>
              <h2>Final results ({event.participantsCount} students)</h2>
            </div>
          </div>

          {myResult ? (
            <div className="ana-kpi-grid" style={{ marginBottom: 14 }}>
              <article className="ana-kpi-card is-blue">
                <span>Your Rank</span>
                <strong>#{myResult.rank}</strong>
                <small>out of {event.participantsCount} students</small>
              </article>
              <article className="ana-kpi-card is-green">
                <span>Percentile</span>
                <strong>{myResult.percentile}%</strong>
                <small>Higher than {myResult.percentile}%</small>
              </article>
              <article className="ana-kpi-card">
                <span>Score</span>
                <strong>
                  {myResult.score}/{myResult.totalQuestions}
                </strong>
                <small>{myResult.accuracyPct}% accuracy</small>
              </article>
            </div>
          ) : (
            <p className="admin-empty-box">You did not participate in this live event.</p>
          )}

          {leaderboard.length > 0 ? (
            <div className="ana-mini-list">
              {leaderboard.map((row) => (
                <div className={`ana-mini-row${row.isMe ? " mock-lb-me" : ""}`} key={`${row.rank}-${row.displayName}`}>
                  <div>
                    <strong>
                      #{row.rank} {row.displayName} {row.isMe ? "(You)" : ""}
                    </strong>
                    <small>
                      {row.username ? `@${row.username} · ` : ""}
                      {row.percentile}th percentile · {Math.round(row.durationSeconds / 60)} min
                    </small>
                  </div>
                  <span className="admin-status active">
                    {row.score}/{row.totalQuestions} ({row.accuracyPct}%)
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="admin-empty-box">No submissions recorded for this event.</p>
          )}
        </section>
      ) : null}
    </div>
  );
}
