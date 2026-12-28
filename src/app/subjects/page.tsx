import { Suspense } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { SubjectCatalog } from "@/components/subjects/subject-catalog";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default function SubjectsPage() {
  return <Suspense fallback={<div className="page-wrap"><LoadingState label="Loading subjects…" /></div>}><SubjectsContent /></Suspense>;
}

async function SubjectsContent() {
  let subjects: { id: string; name: string; slug: string; description: string | null }[] = [];
  let unavailable = false;
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("subjects")
      .select("id, name, slug, description")
      .order("name");
    if (error) unavailable = true;
    else subjects = data ?? [];
  } catch {
    unavailable = true;
  }

  if (unavailable) return <div className="page-wrap"><ErrorState message="Subjects are temporarily unavailable. Please try again shortly." /></div>;
  if (!subjects.length) return <div className="page-wrap"><PageIntro count={0} /><EmptyState title="No subjects yet" message="Subjects will appear here once the catalog is ready." /></div>;

  return (
    <div className="page-wrap">
      <PageIntro count={subjects.length} />
      <SubjectCatalog subjects={subjects} />
    </div>
  );
}

function PageIntro({ count }: { count: number }) {
  return <div className="subject-page-heading"><div className="subject-heading-mark" aria-hidden="true">🎓</div><div><p className="eyebrow">YOUR LEARNING</p><h1>Subjects</h1><p className="welcome-copy">Choose a subject and start preparing for your exams.</p></div><span className="subject-count">{count} {count === 1 ? "subject" : "subjects"}</span></div>;
}
