import { Suspense } from "react";
import Link from "next/link";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default function PracticePage() {
  return <Suspense fallback={<div className="page-wrap"><LoadingState label="Loading practice subjects…" /></div>}><PracticeDirectory /></Suspense>;
}

async function PracticeDirectory() {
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

  if (unavailable) return <div className="page-wrap"><ErrorState message="Practice subjects could not be loaded. Please try again shortly." /></div>;
  if (!subjects.length) return <div className="page-wrap"><PageIntro /><EmptyState title="No subjects yet" message="Subjects will appear here once the catalog is ready." /></div>;

  return (
    <div className="page-wrap">
      <PageIntro />
      <div className="practice-subject-grid">
        {subjects.map((subject) => (
          <Link className="practice-subject-card" href={`/subjects/${subject.slug}/practice`} key={subject.id}>
            <span className="practice-subject-icon" aria-hidden="true">✎</span>
            <span><strong>{subject.name}</strong><small>{subject.description ?? "Randomized questions with immediate explanations"}</small></span>
            <span className="catalog-arrow" aria-hidden="true">↗</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

function PageIntro() {
  return <div className="page-intro"><p className="eyebrow">BUILD YOUR SKILLS</p><h1>Practice</h1><p className="welcome-copy">Choose a subject for a randomized question session. Your answers are saved, with explanations after each response.</p></div>;
}
