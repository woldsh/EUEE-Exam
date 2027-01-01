import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { SubscribeBanner } from "@/components/subscriptions/subscribe-banner";
import { getStreamDefinition, inferStreamFromSlug, isAcademicStream, isMissingStreamColumnError, isStreamSlug } from "@/lib/streams";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getServerLocale } from "@/lib/language-server";
import { translate } from "@/lib/language";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ stream?: string }>;
};

export default function CourseHubPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<div className="page-wrap ref-page-wrap"><LoadingState label="Loading course…" /></div>}>
      <CourseHubContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function CourseHubContent({ params, searchParams }: Props) {
  const locale = await getServerLocale();
  const t = (source: string) => translate(locale, source);
  const { slug } = await params;
  const { stream: streamParam } = await searchParams;

  let course: { id: string; name: string; slug: string; description: string | null; stream: string } | null = null;
  let questionCount = 0;
  let unavailable = false;

  try {
    const supabase = await createSupabaseServerClient();
    const withStream = await supabase
      .from("subjects")
      .select("id, name, slug, description, stream")
      .eq("slug", slug)
      .maybeSingle();

    if (withStream.error) {
      if (isMissingStreamColumnError(withStream.error)) {
        const fallback = await supabase
          .from("subjects")
          .select("id, name, slug, description")
          .eq("slug", slug)
          .maybeSingle();
        if (fallback.error) unavailable = true;
        else if (fallback.data) course = { ...fallback.data, stream: inferStreamFromSlug(fallback.data.slug) };
      } else {
        unavailable = true;
      }
    } else if (withStream.data) {
      course = {
        ...withStream.data,
        stream: isAcademicStream(withStream.data.stream) ? withStream.data.stream : inferStreamFromSlug(withStream.data.slug),
      };
    }

    if (course && !unavailable) {
      const { count } = await supabase
        .from("questions")
        .select("id", { count: "exact", head: true })
        .eq("subject_id", course.id);
      questionCount = count ?? 0;
    }
  } catch {
    unavailable = true;
  }

  if (unavailable) {
    return (
      <div className="page-wrap ref-page-wrap">
        <ErrorState message="Course details are temporarily unavailable. Please try again shortly." />
      </div>
    );
  }
  if (!course) notFound();

  const resolvedStreamSlug =
    streamParam && isStreamSlug(streamParam)
      ? streamParam
      : course.stream === "social-science"
        ? "social-science"
        : course.stream === "natural-science"
          ? "natural-science"
          : null;
  const streamDef = resolvedStreamSlug ? getStreamDefinition(resolvedStreamSlug) : null;
  const backHref = streamDef ? `/streams/${streamDef.slug}` : "/subjects";
  const querySuffix = streamDef ? `?stream=${streamDef.slug}` : "";

  return (
    <div className="page-wrap ref-page-wrap">
      <div className="exam-screen-shell">
        <header className="exam-topbar">
          <Link href={backHref} className="exam-back-btn">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M19 12H5M12 19l-7-7 7-7" />
            </svg>
            {t("Back")}
          </Link>
          <h1 className="exam-topbar-title">{course.name}</h1>
        </header>

        <SubscribeBanner
          courseSlug={course.slug}
          courseName={course.name}
          courseStream={isAcademicStream(course.stream) ? course.stream : "both"}
          streamParam={streamDef?.slug ?? null}
        />

        <section className="exam-type-section" aria-labelledby="choose-exam-type">
          <h2 id="choose-exam-type" className="exam-section-heading">
            {t("Choose exam type")}
          </h2>

          <div className="exam-type-list">
            <Link href={`/subjects/${course.slug}/exams${querySuffix}`} className="exam-type-card">
              <span className="exam-type-icon is-blue" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
                  <path d="M6 12v5c0 1.66 2.69 3 6 3s6-1.34 6-3v-5" />
                </svg>
              </span>
              <span className="exam-type-copy">
                <strong>{t("EUEE Exam")}</strong>
                <small>
                  {t("Past papers organized by year")}
                  {questionCount > 0 ? ` · ${questionCount} ${t("questions")}` : ""}
                </small>
              </span>
              <svg className="exam-type-chevron" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m9 18 6-6-6-6" />
              </svg>
            </Link>

            <Link href={`/subjects/${course.slug}/practice${querySuffix}`} className="exam-type-card">
              <span className="exam-type-icon is-green" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
                  <path d="M14 2v6h6" />
                  <path d="M9.09 13.5a2.5 2.5 0 0 1 4.82.83c0 1.67-2.5 2-2.5 3.17" />
                  <circle cx="11.5" cy="19.2" r=".6" fill="currentColor" stroke="none" />
                </svg>
              </span>
              <span className="exam-type-copy">
                <strong>{t("Model Exam")}</strong>
                <small>{t("Randomized practice test with explanations")}</small>
              </span>
              <svg className="exam-type-chevron" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m9 18 6-6-6-6" />
              </svg>
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
