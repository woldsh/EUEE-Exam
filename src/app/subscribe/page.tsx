import { Suspense } from "react";
import { SubscriptionFlow } from "@/components/subscribe/subscription-flow";
import { LoadingState } from "@/components/ui/states";
import { isStreamSlug } from "@/lib/streams";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = {
  searchParams: Promise<{ subject?: string; stream?: string }>;
};

export default function SubscribePage({ searchParams }: Props) {
  return (
    <Suspense fallback={<div className="page-wrap ref-page-wrap"><LoadingState label="Loading subscription plans…" /></div>}>
      <SubscribeContent searchParams={searchParams} />
    </Suspense>
  );
}

async function SubscribeContent({ searchParams }: Props) {
  const { subject: subjectSlug, stream } = await searchParams;
  const validStream = stream && isStreamSlug(stream) ? stream : null;

  let courseName: string | null = null;
  let courseSlug: string | null = null;

  if (subjectSlug) {
    try {
      const supabase = await createSupabaseServerClient();
      const { data } = await supabase
        .from("subjects")
        .select("name, slug")
        .eq("slug", subjectSlug.trim().toLowerCase())
        .maybeSingle();
      if (data) {
        courseName = data.name;
        courseSlug = data.slug;
      }
    } catch {
      // Fall back to generic "Full Access" title.
    }
  }

  return (
    <div className="page-wrap ref-page-wrap">
      <SubscriptionFlow
        courseName={courseName}
        courseSlug={courseSlug}
        streamParam={validStream}
      />
    </div>
  );
}
