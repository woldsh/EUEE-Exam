"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LoadingState } from "@/components/ui/states";
import { getStreamLabel } from "@/lib/streams";
import type { AcademicStream } from "@/lib/supabase/database.types";

type MockEvent = {
  id: string;
  title: string;
  description: string | null;
  stream: AcademicStream;
  subjectName: string;
  examLabel: string;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  status: "upcoming" | "live" | "ended";
  participantsCount: number;
  submitted: boolean;
  myResult: {
    score: number;
    totalQuestions: number;
    accuracyPct: number;
    rank: number;
    percentile: number;
  } | null;
};

export function MockExamsList() {
  const [events, setEvents] = useState<MockEvent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void fetch("/api/mock-exams", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ events?: MockEvent[] }>) : null))
      .then((body) => {
        if (active && body?.events) setEvents(body.events);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="exam-screen-shell">
      <div className="page-intro">
        <p className="eyebrow">WEEKLY BOT-WIDE EVENTS</p>
        <h1>Live mock exams</h1>
        <p className="welcome-copy">
          Compete with students across Ethiopia. Results stay locked until the event window closes, then national ranks and percentiles are published.
        </p>
      </div>

      {loading ? (
        <LoadingState label="Loading scheduled mock exams…" />
      ) : events.length === 0 ? (
        <p className="admin-empty-box">No live mock exams scheduled yet. Watch @EUEEExam for the next Sunday event!</p>
      ) : (
        <div className="mock-list">
          {events.map((ev) => (
            <article className={`mock-card is-${ev.status}`} key={ev.id}>
              <div className="mock-card-top">
                <span className={`mock-status-pill is-${ev.status}`}>
                  {ev.status === "live" ? "● LIVE NOW" : ev.status === "upcoming" ? "UPCOMING" : "RESULTS OUT"}
                </span>
                <span className="sub-chip is-blue">{getStreamLabel(ev.stream)}</span>
              </div>
              <h3>{ev.title}</h3>
              {ev.description ? <p className="mock-desc">{ev.description}</p> : null}
              <div className="mock-meta">
                <span>{ev.subjectName} · {ev.examLabel}</span>
                <span>⏱ {ev.durationMinutes} min · 👥 {ev.participantsCount} joined</span>
                <span>
                  {ev.status === "upcoming"
                    ? `Opens ${new Date(ev.startsAt).toLocaleString()}`
                    : ev.status === "live"
                      ? `Closes ${new Date(ev.endsAt).toLocaleString()}`
                      : `Ended ${new Date(ev.endsAt).toLocaleDateString()}`}
                </span>
              </div>
              {ev.myResult ? (
                <div className="mock-my-result">
                  <strong>Rank #{ev.myResult.rank}</strong>
                  <span>{ev.myResult.percentile}th percentile</span>
                  <span>
                    {ev.myResult.score}/{ev.myResult.totalQuestions} ({ev.myResult.accuracyPct}%)
                  </span>
                </div>
              ) : null}
              <Link href={`/mock-exams/${ev.id}`} className="sub-choose-btn">
                {ev.status === "live"
                  ? ev.submitted
                    ? "View locked status →"
                    : "Start live exam →"
                  : ev.status === "ended"
                    ? "View national ranking →"
                    : "View event details →"}
              </Link>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
