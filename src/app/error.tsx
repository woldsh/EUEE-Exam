"use client";

import { ErrorState } from "@/components/ui/states";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="page-wrap">
      <ErrorState />
      <button type="button" className="retry-button" onClick={reset}>Try again</button>
    </div>
  );
}
