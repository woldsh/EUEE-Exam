"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { CourseTopicGroup, ExamPaperGroup } from "@/lib/exams";
import type { AcademicStream } from "@/lib/supabase/database.types";
import { FREE_QUESTION_LIMIT, hasStreamAccess } from "@/lib/subscriptions";
import type { UserAccessStatus } from "@/lib/subscriptions-server";
import { useLanguage } from "@/components/providers/language-provider";

type TabMode = "year" | "topic";

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" className="exam-lock-icon" aria-label="Locked">
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

export function ExamYearPicker({
  courseName,
  courseSlug,
  courseStream = "both",
  streamParam,
  papers,
  topics,
  totalQuestions,
}: {
  courseName: string;
  courseSlug: string;
  courseStream?: AcademicStream;
  streamParam: string | null;
  papers: ExamPaperGroup[];
  topics: CourseTopicGroup[];
  totalQuestions: number;
}) {
  const router = useRouter();
  const { t } = useLanguage();
  const [tab, setTab] = useState<TabMode>("year");
  const [selectedPaperKey, setSelectedPaperKey] = useState<string>(papers[0]?.key ?? "");
  const [selectedTopicId, setSelectedTopicId] = useState<string>(topics[0]?.id ?? "");
  const [hasFullAccess, setHasFullAccess] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    void fetch("/api/subscriptions", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<UserAccessStatus>) : null))
      .then((body) => {
        if (active && body) setHasFullAccess(hasStreamAccess(body, courseStream));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [courseStream]);

  const streamSuffix = streamParam ? `&stream=${encodeURIComponent(streamParam)}` : "";
  const backHref = streamParam
    ? `/subjects/${courseSlug}?stream=${encodeURIComponent(streamParam)}`
    : `/subjects/${courseSlug}`;
  const subscribeHref = `/subscribe?course=${encodeURIComponent(courseSlug)}${streamSuffix}`;

  const selectedPaperIndex = papers.findIndex((paper) => paper.key === selectedPaperKey);
  const selectedPaper = selectedPaperIndex >= 0 ? papers[selectedPaperIndex] : null;
  const selectedTopic = topics.find((topic) => topic.id === selectedTopicId) ?? null;

  const isSelectedPaperLocked = !hasFullAccess && selectedPaperIndex > 0;
  const isSelectedTopicLocked = !hasFullAccess && tab === "topic";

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

    if (isSelectedTopicLocked) {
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
          {t("Back")}
        </Link>
        <h1 className="exam-topbar-title">{courseName}</h1>
      </header>

      <div className="exam-picker-card">
        <div className="exam-segmented" role="tablist" aria-label={t("Organize exams")}>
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
            {t("By Exam Year")}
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
            {t("By Topic")}
          </button>
        </div>

        {tab === "year" ? (
          papers.length > 0 ? (
            <div className="exam-year-list" role="radiogroup" aria-label={t("Select exam year")}>
              {papers.map((paper, index) => {
                const selected = paper.key === selectedPaperKey;
                const isFreeFirst = index === 0;
                const isLocked = !hasFullAccess && !isFreeFirst;
                const freeShown = Math.min(FREE_QUESTION_LIMIT, paper.questionCount);

                return (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    key={paper.key}
                    className={`exam-year-card${isLocked ? " is-locked" : " is-free"}${selected ? " selected" : ""}`}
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
                      <small>
                        {hasFullAccess ? (
                          `${paper.questionCount} ${t(paper.questionCount === 1 ? "Question" : "Questions")} ${t("Available")}`
                        ) : isFreeFirst ? (
                          paper.questionCount > FREE_QUESTION_LIMIT
                            ? `${freeShown} ${t("free of")} ${paper.questionCount} ${t("questions")}`
                            : `${paper.questionCount} ${t("free")} ${t(paper.questionCount === 1 ? "question" : "questions")}`
                        ) : (
                          <span className="exam-locked-meta">
                            {paper.questionCount} {t(paper.questionCount === 1 ? "Question" : "Questions")} {t("Available")} <LockIcon />
                          </span>
                        )}
                      </small>
                    </span>
                    <span className={`exam-radio-dot${selected ? " selected" : ""}`} aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="exam-empty-note">
              {t("No exam papers have been added yet")} {courseName}. {t("Upload a JSON file in Admin to add exams by year.")}
            </p>
          )
        ) : topics.length > 0 ? (
          <div className="exam-year-list" role="radiogroup" aria-label={t("Select topic")}>
            {topics.map((topic) => {
              const selected = topic.id === selectedTopicId;
              const isLocked = !hasFullAccess;
              return (
                <button
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  key={topic.id}
                  className={`exam-year-card${isLocked ? " is-locked" : " is-free"}${selected ? " selected" : ""}`}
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
                    <small>
                      {isLocked ? (
                        <span className="exam-locked-meta">
                          {topic.questionCount} {t(topic.questionCount === 1 ? "Question" : "Questions")} {t("Available")} <LockIcon />
                        </span>
                      ) : (
                        `${topic.questionCount} ${t(topic.questionCount === 1 ? "Question" : "Questions")} ${t("Available")}`
                      )}
                    </small>
                  </span>
                  <span className={`exam-radio-dot${selected ? " selected" : ""}`} aria-hidden="true" />
                </button>
              );
            })}
          </div>
        ) : (
          <p className="exam-empty-note">
            {t("No topics found")} {courseName}. {t("Topics are created automatically when uploading JSON questions with a")} <code>topic</code> {t("field.")}
          </p>
        )}
      </div>

      <div className="exam-sticky-cta">
        <button
          type="button"
          className={`exam-start-btn${isSelectedPaperLocked || isSelectedTopicLocked ? " is-upgrade" : ""}`}
          disabled={!canStart}
          onClick={handleStart}
        >
          {isSelectedPaperLocked || isSelectedTopicLocked
            ? t("🔒 Unlock Full Access — Subscribe →")
            : tab === "year"
              ? t("Start Official EUEE Exam →")
              : t("Start Topic Exam →")}
        </button>
      </div>
    </div>
  );
}
