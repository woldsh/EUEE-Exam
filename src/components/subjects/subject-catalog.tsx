"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { getCourseCover } from "@/lib/course-images";
import type { StreamSlug } from "@/lib/streams";
import { useLanguage } from "@/components/providers/language-provider";
import { PromoOfferStrip } from "@/components/subscriptions/promo-offer-strip";

type Course = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  imageUrl?: string | null;
  questionCount?: number;
};

export function SubjectCatalog({
  subjects,
  streamTitle,
  streamSlug,
}: {
  subjects: Course[];
  streamTitle?: string;
  streamSlug?: StreamSlug;
}) {
  const [query, setQuery] = useState("");
  const { t } = useLanguage();
  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    if (!normalized) return subjects;
    return subjects.filter((subject) =>
      `${subject.name} ${subject.description ?? ""}`.toLocaleLowerCase().includes(normalized),
    );
  }, [query, subjects]);

  return (
    <div className="ref-shell">
      <header className="ref-header-card">
        <Link href="/subjects" className="ref-back-button" aria-label={t("Back to streams")}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 18-6-6 6-6" />
          </svg>
        </Link>
        <h1 className="ref-header-title">{t(streamTitle ?? "Courses")}</h1>
        <span className="ref-header-pill">
          {subjects.length} {t(subjects.length === 1 ? "Course" : "Courses")}
        </span>
      </header>

      <PromoOfferStrip stream={streamSlug} />

      <label className="ref-search-bar">
        <svg className="ref-search-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <span className="sr-only">{t("Search courses")}</span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={`${t("Search")} ${streamTitle ? t(streamTitle).toLocaleLowerCase() : t("courses")}...`}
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

      {filtered.length ? (
        <div className="ref-card-grid">
          {filtered.map((subject) => {
            const cover = getCourseCover(subject.slug, subject.name, subject.imageUrl);
            const qCount = subject.questionCount ?? 0;
            const href = streamSlug
              ? `/subjects/${subject.slug}?stream=${streamSlug}`
              : `/subjects/${subject.slug}`;
            return (
              <Link
                className="ref-photo-card ref-course-card"
                href={href}
                key={subject.id}
                style={{ backgroundImage: `url("${cover.imageUrl}")` }}
              >
                <div className="ref-photo-overlay" aria-hidden="true" />
                <div className="ref-photo-content">
                  <strong className="ref-course-title">{subject.name}</strong>
                  <span>
                    {qCount > 0
                      ? `${qCount} ${t(qCount === 1 ? "question" : "questions")}`
                      : subject.description ?? cover.subtitle}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <p className="subject-search-empty">
          {subjects.length === 0
            ? t("No courses have been added to this stream yet. Ask an admin to add courses.")
            : `${t("No courses match")} “${query}”. ${t("Try another search.")}`}
        </p>
      )}
    </div>
  );
}
