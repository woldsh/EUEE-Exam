import { Suspense } from "react";
import { StreamCatalog } from "@/components/streams/stream-catalog";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { loadCatalogCourses } from "@/lib/catalog";

export default function SubjectsPage() {
  return (
    <Suspense fallback={<div className="page-wrap"><LoadingState label="Loading streams…" /></div>}>
      <StreamsContent />
    </Suspense>
  );
}

async function StreamsContent() {
  const { courses, unavailable } = await loadCatalogCourses();

  if (unavailable) {
    return (
      <div className="page-wrap">
        <ErrorState message="Streams and courses are temporarily unavailable. Please try again shortly." />
      </div>
    );
  }

  return (
    <div className="page-wrap ref-page-wrap">
      <StreamCatalog courses={courses} />
    </div>
  );
}
