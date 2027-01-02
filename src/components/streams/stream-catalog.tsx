"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { courseBelongsToStream, STREAMS } from "@/lib/streams";
import type { AcademicStream } from "@/lib/supabase/database.types";
import { useLanguage } from "@/components/providers/language-provider";
import { PromoOfferStrip } from "@/components/subscriptions/promo-offer-strip";

export type StreamCourseItem = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  stream: AcademicStream;
  questionCount: number;
};

function GradCapIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
      <path d="M6 12v5c0 1.66 2.69 3 6 3s6-1.34 6-3v-5" />
    </svg>
  );
}

export function StreamCatalog({ courses }: { courses: StreamCourseItem[] }) {
  const [query, setQuery] = useState("");
  const { t } = useLanguage();
  const normalized = query.trim().toLocaleLowerCase();

  const streamSummaries = useMemo(
    () =>
      STREAMS.map((stream) => {
        const streamCourses = courses.filter((course) => courseBelongsToStream(course.stream, stream.slug));
        const totalQuestions = streamCourses.reduce((sum, item) => sum + item.questionCount, 0);
        return {
          ...stream,
          courseCount: streamCourses.length,
          totalQuestions,
        };
      }),
    [courses],
  );

  const filteredStreams = useMemo(() => {
    if (!normalized) return streamSummaries;
    return streamSummaries.filter(
      (stream) =>
        `${stream.name} ${stream.tagline}`.toLocaleLowerCase().includes(normalized) ||
        courses.some(
          (course) =>
            courseBelongsToStream(course.stream, stream.slug) &&
            `${course.name} ${course.description ?? ""}`.toLocaleLowerCase().includes(normalized),
        ),
    );
  }, [courses, normalized, streamSummaries]);

  const matchingCourses = useMemo(() => {
    if (!normalized) return [];
    return courses.filter((course) =>
      `${course.name} ${course.description ?? ""}`.toLocaleLowerCase().includes(normalized),
    );
  }, [courses, normalized]);

  return (
    <div className="ref-shell">
      <header className="ref-header-card">
        <div className="ref-header-icon" aria-hidden="true">
          <GradCapIcon />
        </div>
        <h1 className="ref-header-title">{t("Streams")}</h1>
        <span className="ref-header-pill">
          {STREAMS.length} {t("Streams")}
        </span>
      </header>

      <PromoOfferStrip />

      <label className="ref-search-bar">
        <svg className="ref-search-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <span className="sr-only">{t("Search streams or courses")}</span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("Search streams or courses...")}
        />
        {query ? (
          <button
            type="button"
            className="ref-search-clear"
            onClick={() => setQuery("")}
            aria-label={t("Clear search")}
          >
            ×
          </button>
        ) : null}
      </label>

      {filteredStreams.length ? (
        <div className="ref-card-grid">
          {filteredStreams.map((stream) => (
            <Link
              key={stream.slug}
              href={`/streams/${stream.slug}`}
              className="ref-photo-card"
              style={{
                backgroundImage: `url(${stream.image})`,
              }}
            >
              <div className="ref-photo-overlay" aria-hidden="true" />
              <div className="ref-photo-content">
                <strong>{stream.name}</strong>
                <span>
                  {stream.courseCount} {stream.courseCount === 1 ? "course" : "courses"}
                </span>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <p className="subject-search-empty">{t("No streams or courses match")} “{query}”.</p>
      )}

      {matchingCourses.length > 0 ? (
        <section className="ref-quick-courses" aria-label={t("Matching courses")}>
          <p className="ref-section-label">{t("Matching courses")}</p>
          <div className="ref-course-list">
            {matchingCourses.map((course) => (
              <Link className="ref-course-row" href={`/subjects/${course.slug}`} key={course.id}>
                <span className="ref-course-row-copy">
                  <strong>{course.name}</strong>
                  <small>
                    {course.questionCount} {t(course.questionCount === 1 ? "question" : "questions")}
                    {course.stream === "both"
                      ? ` · ${t("Both streams")}`
                      : course.stream === "natural-science"
                        ? ` · ${t("Natural Science")}`
                        : ` · ${t("Social Science")}`}
                  </small>
                </span>
                <span className="ref-course-row-arrow" aria-hidden="true">→</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
