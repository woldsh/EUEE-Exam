import { Suspense } from "react";
import { notFound } from "next/navigation";
import { SubjectCatalog } from "@/components/subjects/subject-catalog";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { loadCatalogCourses } from "@/lib/catalog";
import { courseBelongsToStream, getStreamDefinition, isStreamSlug } from "@/lib/streams";

export default function StreamCoursesPage({ params }: { params: Promise<{ stream: string }> }) {
  return (
    <Suspense fallback={<div className="page-wrap"><LoadingState label="Loading courses…" /></div>}>
      <StreamCoursesContent params={params} />
    </Suspense>
  );
}

async function StreamCoursesContent({ params }: { params: Promise<{ stream: string }> }) {
  const { stream: streamParam } = await params;
  if (!isStreamSlug(streamParam)) notFound();

  const streamDef = getStreamDefinition(streamParam);
  if (!streamDef) notFound();

  const { courses, unavailable } = await loadCatalogCourses();
  if (unavailable) {
    return (
      <div className="page-wrap">
        <ErrorState message="Courses are temporarily unavailable. Please try again shortly." />
      </div>
    );
  }

  const streamCourses = courses.filter((course) => courseBelongsToStream(course.stream, streamDef.slug));

  return (
    <div className="page-wrap ref-page-wrap">
      <SubjectCatalog
        subjects={streamCourses}
        streamTitle={streamDef.name}
        streamSlug={streamDef.slug}
      />
    </div>
  );
}
