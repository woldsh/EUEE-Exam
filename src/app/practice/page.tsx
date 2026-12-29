import { Suspense } from "react";
import Link from "next/link";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { loadCatalogCourses } from "@/lib/catalog";
import { courseBelongsToStream, STREAMS } from "@/lib/streams";

export default function PracticePage() {
  return <Suspense fallback={<div className="page-wrap"><LoadingState label="Loading practice courses…" /></div>}><PracticeDirectory /></Suspense>;
}

async function PracticeDirectory() {
  const { courses, unavailable } = await loadCatalogCourses();

  if (unavailable) return <div className="page-wrap"><ErrorState message="Practice courses could not be loaded. Please try again shortly." /></div>;
  if (!courses.length) return <div className="page-wrap"><PageIntro /><EmptyState title="No courses yet" message="Courses will appear here once an admin adds them." /></div>;

  return (
    <div className="page-wrap">
      <PageIntro />
      {STREAMS.map((stream) => {
        const streamCourses = courses.filter((course) => courseBelongsToStream(course.stream, stream.slug));
        if (!streamCourses.length) return null;
        return (
          <section className="practice-stream-section" key={stream.slug} aria-labelledby={`practice-${stream.slug}`}>
            <div className="section-heading">
              <div>
                <p className="eyebrow">{stream.slug === "natural-science" ? "STREAM 01" : "STREAM 02"}</p>
                <h2 id={`practice-${stream.slug}`}>{stream.name}</h2>
              </div>
              <Link className="text-link" href={`/streams/${stream.slug}`}>View courses ↗</Link>
            </div>
            <div className="practice-subject-grid">
              {streamCourses.map((course) => (
                <Link className="practice-subject-card" href={`/subjects/${course.slug}/practice?stream=${stream.slug}`} key={`${stream.slug}-${course.id}`}>
                  <span className="practice-subject-icon" aria-hidden="true">✎</span>
                  <span>
                    <strong>{course.name}</strong>
                    <small>
                      {course.questionCount > 0
                        ? `${course.questionCount} ${course.questionCount === 1 ? "question" : "questions"} ready`
                        : course.description ?? "No questions added yet"}
                    </small>
                  </span>
                  <span className="catalog-arrow" aria-hidden="true">↗</span>
                </Link>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function PageIntro() {
  return <div className="page-intro"><p className="eyebrow">BUILD YOUR SKILLS</p><h1>Practice</h1><p className="welcome-copy">Choose a course from Natural Science or Social Science for a randomized question session.</p></div>;
}
