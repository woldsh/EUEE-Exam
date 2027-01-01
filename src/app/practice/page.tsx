import { Suspense } from "react";
import Link from "next/link";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { loadCatalogCourses } from "@/lib/catalog";
import { courseBelongsToStream, STREAMS } from "@/lib/streams";
import { getServerLocale } from "@/lib/language-server";
import { translate, type AppLocale } from "@/lib/language";

export default function PracticePage() {
  return <Suspense fallback={<div className="page-wrap"><LoadingState label="Loading practice courses…" /></div>}><PracticeDirectory /></Suspense>;
}

async function PracticeDirectory() {
  const { courses, unavailable } = await loadCatalogCourses();
  const locale = await getServerLocale();
  const t = (source: string) => translate(locale, source);

  if (unavailable) return <div className="page-wrap"><ErrorState message="Practice courses could not be loaded. Please try again shortly." /></div>;
  if (!courses.length) return <div className="page-wrap"><PageIntro locale={locale} /><EmptyState title="No courses yet" message="Courses will appear here once an admin adds them." /></div>;

  return (
    <div className="page-wrap">
      <PageIntro locale={locale} />
      {STREAMS.map((stream) => {
        const streamCourses = courses.filter((course) => courseBelongsToStream(course.stream, stream.slug));
        if (!streamCourses.length) return null;
        return (
          <section className="practice-stream-section" key={stream.slug} aria-labelledby={`practice-${stream.slug}`}>
            <div className="section-heading">
              <div>
                <p className="eyebrow">{stream.slug === "natural-science" ? "STREAM 01" : "STREAM 02"}</p>
                <h2 id={`practice-${stream.slug}`}>{t(stream.name)}</h2>
              </div>
              <Link className="text-link" href={`/streams/${stream.slug}`}>{t("View courses")} ↗</Link>
            </div>
            <div className="practice-subject-grid">
              {streamCourses.map((course) => (
                <Link className="practice-subject-card" href={`/subjects/${course.slug}/practice?stream=${stream.slug}`} key={`${stream.slug}-${course.id}`}>
                  <span className="practice-subject-icon" aria-hidden="true">✎</span>
                  <span>
                    <strong>{course.name}</strong>
                    <small>
                      {course.questionCount > 0
                        ? `${course.questionCount} ${t(course.questionCount === 1 ? "question" : "questions")} ${t("ready")}`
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

function PageIntro({ locale }: { locale: AppLocale }) {
  const t = (source: string) => translate(locale, source);
  return <div className="page-intro"><p className="eyebrow">{t("BUILD YOUR SKILLS")}</p><h1>{t("Practice")}</h1><p className="welcome-copy">{t("Choose a course from Natural Science or Social Science for a randomized question session.")}</p></div>;
}
