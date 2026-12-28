"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

type Subject = { id: string; name: string; slug: string; description: string | null };

const visuals: Record<string, { icon: string; className: string; subtitle: string }> = {
  mathematics: { icon: "∑", className: "subject-art-math", subtitle: "Numbers, patterns & problem solving" },
  physics: { icon: "⚛", className: "subject-art-physics", subtitle: "Understand how the world works" },
  chemistry: { icon: "⚗", className: "subject-art-chemistry", subtitle: "Explore matter and reactions" },
  biology: { icon: "⌘", className: "subject-art-biology", subtitle: "Study life and living systems" },
  english: { icon: "Aa", className: "subject-art-english", subtitle: "Read, write & communicate clearly" },
};

export function SubjectCatalog({ subjects }: { subjects: Subject[] }) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    return subjects.filter((subject) => `${subject.name} ${subject.description ?? ""}`.toLocaleLowerCase().includes(normalized));
  }, [query, subjects]);

  return (
    <>
      <label className="subject-search">
        <span aria-hidden="true">⌕</span>
        <span className="sr-only">Search subjects</span>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search subjects…" />
      </label>
      {filtered.length ? (
        <div className="subject-grid">
          {filtered.map((subject) => {
            const visual = visuals[subject.slug] ?? { icon: "✦", className: "subject-art-default", subtitle: "Explore lessons and past exams" };
            return (
              <Link className={`subject-card ${visual.className}`} href={`/subjects/${subject.slug}/exams`} key={subject.id}>
                <span className="subject-art-icon" aria-hidden="true">{visual.icon}</span>
                <span className="subject-card-copy"><strong>{subject.name}</strong><small>{subject.description ?? visual.subtitle}</small></span>
                <span className="subject-card-arrow" aria-hidden="true">↗</span>
              </Link>
            );
          })}
        </div>
      ) : (
        <p className="subject-search-empty">No subjects match “{query}”. Try another search.</p>
      )}
    </>
  );
}
