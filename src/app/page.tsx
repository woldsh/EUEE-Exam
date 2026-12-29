import { Suspense } from "react";
import Link from "next/link";
import { HomeGreeting } from "@/components/auth/home-greeting";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { loadCatalogCourses } from "@/lib/catalog";
import { courseBelongsToStream, STREAMS } from "@/lib/streams";

const steps = [
  { number: "01", title: "Pick your stream", description: "Start with Natural Science or Social Science.", icon: "▦" },
  { number: "02", title: "Select a course", description: "Choose a course to view questions and past exams.", icon: "▤" },
  { number: "03", title: "Practice with purpose", description: "Answer randomized sets and learn from explanations.", icon: "✎" },
];

export default function HomePage() {
  return <Suspense fallback={<div className="page-wrap"><LoadingState /></div>}><HomeContent /></Suspense>;
}

async function HomeContent() {
  const { courses, unavailable } = await loadCatalogCourses();

  return (
    <div className="page-wrap">
      <section className="welcome-row">
        <div><HomeGreeting /></div>
        <div className="welcome-art" aria-hidden="true"><div className="art-circle"><span>✦</span></div><span className="art-dot dot-one"/><span className="art-dot dot-two"/><span className="art-line"/></div>
      </section>

      <section className="content-section" aria-labelledby="streams-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">CHOOSE YOUR STREAM</p>
            <h2 id="streams-title">Natural &amp; Social Science</h2>
          </div>
          <Link className="text-link" href="/subjects">Open streams <span aria-hidden="true">↗</span></Link>
        </div>
        {unavailable ? (
          <ErrorState message="Streams are temporarily unavailable. Check the Supabase connection and try again." />
        ) : (
          <div className="ref-card-grid">
            {STREAMS.map((stream) => {
              const count = courses.filter((course) => courseBelongsToStream(course.stream, stream.slug)).length;
              return (
                <Link
                  key={stream.slug}
                  href={`/streams/${stream.slug}`}
                  className="ref-photo-card"
                  style={{ backgroundImage: `url(${stream.image})` }}
                >
                  <div className="ref-photo-overlay" aria-hidden="true" />
                  <div className="ref-photo-content">
                    <strong>{stream.name}</strong>
                    <span>{count} {count === 1 ? "course" : "courses"}</span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <section className="quick-start" aria-labelledby="quick-start-title">
        <div className="section-heading"><div><p className="eyebrow">GETTING STARTED</p><h2 id="quick-start-title">A little progress goes a long way</h2></div><span className="section-caption">Your journey, one step at a time</span></div>
        <div className="starter-grid">{steps.map((step) => <article className="starter-card" key={step.number}><div className="card-top"><span className="card-icon">{step.icon}</span><span className="card-number">{step.number}</span></div><h3>{step.title}</h3><p>{step.description}</p></article>)}</div>
      </section>

      <section className="bottom-note"><span className="note-star">✦</span><p><strong>Small steps add up.</strong> Come back for a focused session whenever you’re ready.</p></section>
    </div>
  );
}
