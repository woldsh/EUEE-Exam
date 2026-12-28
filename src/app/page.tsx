import { Suspense } from "react";
import Link from "next/link";
import { HomeGreeting } from "@/components/auth/home-greeting";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const steps = [
  { number: "01", title: "Choose a subject", description: "Build strong foundations one topic at a time.", icon: "▦" },
  { number: "02", title: "Explore past exams", description: "Find exam papers and questions by year.", icon: "▤" },
  { number: "03", title: "Practice with purpose", description: "Work through questions and learn from each answer.", icon: "✎" },
];

export default function HomePage() {
  return <Suspense fallback={<div className="page-wrap"><LoadingState /></div>}><HomeContent /></Suspense>;
}

async function HomeContent() {
  let subjects: { id: string; name: string; slug: string; description: string | null }[] = [];
  let subjectsUnavailable = false;

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("subjects")
      .select("id, name, slug, description")
      .order("name");
    if (error) subjectsUnavailable = true;
    else subjects = data ?? [];
  } catch {
    subjectsUnavailable = true;
  }

  return (
    <div className="page-wrap">
      <section className="welcome-row">
        <div><HomeGreeting /></div>
        <div className="welcome-art" aria-hidden="true"><div className="art-circle"><span>✦</span></div><span className="art-dot dot-one"/><span className="art-dot dot-two"/><span className="art-line"/></div>
      </section>

      <section className="quick-start" aria-labelledby="quick-start-title">
        <div className="section-heading"><div><p className="eyebrow">GETTING STARTED</p><h2 id="quick-start-title">A little progress goes a long way</h2></div><span className="section-caption">Your journey, one step at a time</span></div>
        <div className="starter-grid">{steps.map((step) => <article className="starter-card" key={step.number}><div className="card-top"><span className="card-icon">{step.icon}</span><span className="card-number">{step.number}</span></div><h3>{step.title}</h3><p>{step.description}</p></article>)}</div>
      </section>

      <section className="content-section" aria-labelledby="subjects-title">
        <div className="section-heading"><div><p className="eyebrow">PICK UP WHERE YOU ARE</p><h2 id="subjects-title">Your subjects</h2></div><Link className="text-link" href="/subjects">All subjects <span aria-hidden="true">↗</span></Link></div>
        {subjectsUnavailable ? (
          <ErrorState message="Subjects are temporarily unavailable. Check the Supabase connection and try again." />
        ) : subjects.length === 0 ? (
          <EmptyState title="Your study list is ready when you are" message="Subjects and practice materials will appear here as they are added." />
        ) : (
          <div className="catalog-grid">{subjects.slice(0, 4).map((subject) => <Link className="catalog-card" href={`/subjects/${subject.slug}/exams`} key={subject.id}><span className="catalog-icon">▦</span><span className="catalog-card-copy"><strong>{subject.name}</strong><small>{subject.description ?? "Browse exams and questions"}</small></span><span className="catalog-arrow" aria-hidden="true">↗</span></Link>)}</div>
        )}
      </section>

      <section className="bottom-note"><span className="note-star">✦</span><p><strong>Small steps add up.</strong> Come back for a focused session whenever you’re ready.</p></section>
    </div>
  );
}
