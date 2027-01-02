import { Suspense } from "react";
import { MockExamRunner } from "@/components/mock-exams/mock-exam-runner";
import { LoadingState } from "@/components/ui/states";

type Props = { params: Promise<{ id: string }> };

export default function MockExamEventPage({ params }: Props) {
  return (
    <Suspense fallback={<div className="page-wrap ref-page-wrap"><LoadingState label="Loading mock exam…" /></div>}>
      <MockExamEventContent params={params} />
    </Suspense>
  );
}

async function MockExamEventContent({ params }: Props) {
  const { id } = await params;
  return (
    <div className="page-wrap ref-page-wrap">
      <MockExamRunner eventId={id} />
    </div>
  );
}
