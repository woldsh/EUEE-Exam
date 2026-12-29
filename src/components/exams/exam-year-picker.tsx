"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { CourseTopicGroup, ExamPaperGroup } from "@/lib/exams";
import { FREE_QUESTION_LIMIT } from "@/lib/subscriptions";

type TabMode = "year" | "topic";

export function ExamYearPicker({
  courseName,
  courseSlug,
  streamParam,
  papers,
  topics,
  totalQuestions,
  hasFullAccess,
}: {
  courseName: string;
  courseSlug: string;
  streamParam: string | null;
  papers: ExamPaperGroup[];
  topics: CourseTopicGroup[];
  totalQuestions: number;
  hasFullAccess: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<TabMode>("year");
  const [selectedPaperKey, setSelectedPaperKey] = useState<string>(papers[0]?.key ?? "");
  const [selectedTopicId, setSelectedTopicId] = useState<string>(topics[0]?.id ?? "");

  const streamSuffix = streamParam ? `&stream=${encodeURIComponent(streamParam)}` : "";
  const backHref = streamParam
    ? `/subjects/${courseSlug}?stream=${encodeURIComponent(streamParam)}`
    : `/subjects/${courseSlug}`;
  const subscribeHref = `/subscribe?subject=${encodeURIComponent(courseSlug)}${streamParam ? `&stream=${encodeURIComponent(streamParam)}` : ""}`;

  const selectedIndex = papers.findIndex((paper) => paper.key === selectedPaperKey);
  const selectedPaper = selectedIndex >= 0 ? papers[selectedIndex] : null;
  const isSelectedPaperLocked = !hasFullAccess && selectedIndex > 0;
  const selectedTopic = topics.find((topic) => topic.id === selectedTopicId) ?? null;

  function handleStart() {
    if (tab === "year") {
      if (isSelectedPaperLocked) {
        router.push(subscribeHref);
        return;
      }
      if (selectedPaper) {
        const paramKey = selectedPaper.filterType === "exam_id" ? "exam_id" : "source";
        router.push(
          `/subjects/${courseSlug}/exam?${paramKey}=${encodeURIComponent(selectedPaper.filterValue)}&title=${encodeURIComponent(selectedPaper.shortLabel)}${streamSuffix}`,
        );
        return;
      }
      if (totalQuestions > 0) {
        router.push(
          `/subjects/${courseSlug}/exam?source=__all__&title=${encodeURIComponent(`All ${courseName}`)}${streamSuffix}`,
        );
      }
      return;
    }

    if (!hasFullAccess) {
      router.push(subscribeHref);
      return;
    }

    if (selectedTopic) {
      router.push(
        `/subjects/${courseSlug}/exam?topic_id=${encodeURIComponent(selectedTopic.id)}&title=${encodeURIComponent(selectedTopic.name)}${streamSuffix}`,
      );
    }
  }

  const canStart =
    tab === "year" ? Boolean(selectedPaper) || totalQuestions > 0 : Boolean(selectedTopic);

  return (
    <div className="exam-screen-shell">
      <header className="exam-topbar">
        <Link href={backHref} className="exam-back-btn">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
          Back
        </Link>
        <h1 className="exam-topbar-title">{courseName}</h1>
      </header>

      <div className="exam-picker-card">
        <div className="exam-segmented" role="tablist" aria-label="Organize exams">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "year"}
            className={`exam-segmented-btn${tab === "year" ? " active" : ""}`}
            onClick={() => setTab("year")}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <path d="M16 2v4M8 2v4M3 10h18" />
            </svg>
            By Exam Year
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "topic"}
            className={`exam-segmented-btn${tab === "topic" ? " active" : ""}`}
            onClick={() => setTab("topic")}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H12v17H4.5A2.5 2.5 0 0 0 2 22V5.5Z" />
              <path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H12v17h7.5a2.5 2.5 0 0 1 2.5 2V5.5Z" />
            </svg>
            By Topic
          </button>
        </div>

        {tab === "year" ? (
          papers.length > 0 ? (
            <div className="exam-year-list" role="radiogroup" aria-label="Select exam year">
              {papers.map((paper, index) => {
                const selected = paper.key === selectedPaperKey;
                const isFreeCard = !hasFullAccess && index === 0;
                const isLockedCard = !hasFullAccess && index > 0;
                const freeShown = Math.min(FREE_QUESTION_LIMIT, paper.questionCount);

                return (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    key={paper.key}
                    className={`exam-year-card${isFreeCard ? " is-free" : ""}${isLockedCard ? " is-locked" : ""}${selected ? " selected" : ""}`}
                    onClick={() => setSelectedPaperKey(paper.key)}
                  >
                    <span className="exam-year-icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
                        <path d="M6 12v5c0 1.66 2.69 3 6 3s6-1.34 6-3v-5" />
                      </svg>
                    </span>
                    <span className="exam-year-copy">
                      <strong>{paper.title}</strong>
                      {isFreeCard ? (
                        <small className="exam-free-text">
                          {paper.questionCount > FREE_QUESTION_LIMIT
                            ? `${freeShown} free of ${paper.questionCount} questions`
                            : `${paper.questionCount} free questions`}
                        </small>
                      ) : isLockedCard ? (
                        <small className="exam-locked-text">
                          {paper.questionCount} {paper.questionCount === 1 ? "Question" : "Questions"} Available
                          <span className="exam-lock-icon" aria-label="Locked"> 🔒</span>
                        </small>
                      ) : (
                        <small>
                          {paper.questionCount} {paper.questionCount === 1 ? "Question" : "Questions"} Available
                        </small>
                      )}
                    </span>
                    <span className={`exam-radio-dot${selected ? " selected" : ""}`} aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="exam-empty-note">
              No exam papers have been added for {courseName} yet. Upload a JSON file in Admin to add exams by year.
            </p>
          )
        ) : topics.length > 0 ? (
          <div className="exam-year-list" role="radiogroup" aria-label="Select topic">
            {topics.map((topic) => {
              const selected = topic.id === selectedTopicId;
              const isLockedCard = !hasFullAccess;
              return (
                <button
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  key={topic.id}
                  className={`exam-year-card${isLockedCard ? " is-locked" : ""}${selected ? " selected" : ""}`}
                  onClick={() => setSelectedTopicId(topic.id)}
                >
                  <span className="exam-year-icon is-topic" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                    </svg>
                  </span>
                  <span className="exam-year-copy">
                    <strong>{topic.name}</strong>
                    <small className={isLockedCard ? "exam-locked-text" : undefined}>
                      {topic.questionCount} {topic.questionCount === 1 ? "Question" : "Questions"} Available
                      {isLockedCard ? <span className="exam-lock-icon" aria-label="Locked"> 🔒</span> : null}
                    </small>
                  </span>
                  <span className={`exam-radio-dot${selected ? " selected" : ""}`} aria-hidden="true" />
                </button>
              );
            })}
          </div>
        ) : (
          <p className="exam-empty-note">
            No topics found for {courseName} yet. Topics are created automatically when uploading JSON questions with a <code>topic</code> field.
          </p>
        )}
      </div>

      <div className="exam-sticky-cta">
        <button
          type="button"
          className={`exam-start-btn${(tab === "year" && isSelectedPaperLocked) || (tab === "topic" && !hasFullAccess) ? " is-locked-cta" : ""}`}
          disabled={!canStart}
          onClick={handleStart}
        >
          {tab === "year"
            ? isSelectedPaperLocked
              ? "🔒 Unlock Full Exam Access →"
              : "Start Official EUEE Exam →"
            : !hasFullAccess
              ? "🔒 Subscribe to Unlock Topics →"
              : "Start Topic Exam →"}
        </button>
      </div>
    </div>
  );
}
