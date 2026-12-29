"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { StreamSlug } from "@/lib/streams";

type Course = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  questionCount?: number;
};

const visuals: Record<string, { icon: string; className: string; subtitle: string }> = {
  mathematics: { icon: "∑", className: "subject-art-math", subtitle: "Numbers, calculus & problem solving" },
  "mathematics-social": { icon: "∑", className: "subject-art-math", subtitle: "Applied math & data reasoning" },
  "social-mathematics": { icon: "∑", className: "subject-art-math", subtitle: "Applied math & data reasoning" },
  physics: { icon: "⚛", className: "subject-art-physics", subtitle: "Mechanics, electricity & waves" },
  chemistry: { icon: "⚗", className: "subject-art-chemistry", subtitle: "Matter, bonding & reactions" },
  biology: { icon: "🧬", className: "subject-art-biology", subtitle: "Life, cells & living systems" },
  english: { icon: "Aa", className: "subject-art-english", subtitle: "Reading, grammar & vocabulary" },
  history: { icon: "🏛", className: "subject-art-history", subtitle: "Ethiopian & world history" },
  geography: { icon: "🌐", className: "subject-art-geography", subtitle: "Maps, climate & human systems" },
  economics: { icon: "📈", className: "subject-art-economics", subtitle: "Markets, growth & policy" },
  civics: { icon: "⚖", className: "subject-art-civics", subtitle: "Ethics, law & citizenship" },
  sat: { icon: "✦", className: "subject-art-sat", subtitle: "Verbal & quantitative aptitude" },
  "scholastic-aptitude-test": { icon: "✦", className: "subject-art-sat", subtitle: "Verbal & quantitative aptitude" },
};

function getCourseVisual(slug: string) {
  return (
    visuals[slug.toLowerCase()] ?? {
      icon: "📘",
      className: "subject-art-default",
      subtitle: "Practice questions & exams",
    }
  );
}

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
        <Link href="/subjects" className="ref-back-button" aria-label="Back to streams">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 18-6-6 6-6" />
          </svg>
        </Link>
        <h1 className="ref-header-title">{streamTitle ?? "Courses"}</h1>
        <span className="ref-header-pill">
          {subjects.length} {subjects.length === 1 ? "Course" : "Courses"}
        </span>
      </header>

      <label className="ref-search-bar">
        <svg className="ref-search-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <span className="sr-only">Search courses</span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={`Search ${streamTitle ? streamTitle.toLowerCase() : "courses"}...`}
        />
        {query ? (
          <button
            type="button"
            className="ref-search-clear"
            onClick={() => setQuery("")}
            aria-label="Clear search"
          >
            ×
          </button>
        ) : null}
      </label>

      {filtered.length ? (
        <div className="ref-card-grid">
          {filtered.map((subject) => {
            const visual = getCourseVisual(subject.slug);
            const qCount = subject.questionCount ?? 0;
            const href = streamSlug
              ? `/subjects/${subject.slug}/practice?stream=${streamSlug}`
              : `/subjects/${subject.slug}/practice`;
            return (
              <Link className={`ref-photo-card ref-course-card ${visual.className}`} href={href} key={subject.id}>
                <span className="ref-course-glyph" aria-hidden="true">{visual.icon}</span>
                <div className="ref-photo-overlay" aria-hidden="true" />
                <div className="ref-photo-content">
                  <strong>{subject.name}</strong>
                  <span>
                    {qCount > 0
                      ? `${qCount} ${qCount === 1 ? "question" : "questions"}`
                      : subject.description ?? visual.subtitle}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <p className="subject-search-empty">
          {subjects.length === 0
            ? "No courses have been added to this stream yet. Ask an admin to add courses."
            : `No courses match “${query}”. Try another search.`}
        </p>
      )}
    </div>
  );
}
