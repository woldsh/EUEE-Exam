import { Suspense } from "react";
import { MockExamsList } from "@/components/mock-exams/mock-exams-list";
import { LoadingState } from "@/components/ui/states";

export default function MockExamsPage() {
  return (
    <Suspense fallback={<div className="page-wrap ref-page-wrap"><LoadingState label="Loading live mock exams…" /></div>}>
      <div className="page-wrap ref-page-wrap">
        <MockExamsList />
      </div>
    </Suspense>
  );
}
