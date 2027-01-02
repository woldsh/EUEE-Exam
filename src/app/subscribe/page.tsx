import { Suspense } from "react";
import { SubscribeClient } from "@/components/subscriptions/subscribe-client";
import { LoadingState } from "@/components/ui/states";
import { isStreamSlug } from "@/lib/streams";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = {
  searchParams: Promise<{ course?: string; stream?: string; group?: string; promo?: string }>;
};

export default function SubscribePage({ searchParams }: Props) {
  return (
    <Suspense fallback={<div className="page-wrap ref-page-wrap"><LoadingState label="Loading subscription plans…" /></div>}>
      <SubscribeContent searchParams={searchParams} />
    </Suspense>
  );
}

async function SubscribeContent({ searchParams }: Props) {
  const { course: courseSlugRaw, stream: streamParam, group: groupParam, promo: promoParam } = await searchParams;
  const courseSlug = courseSlugRaw?.trim().toLowerCase() || null;
  const validStream = streamParam && isStreamSlug(streamParam) ? streamParam : null;
  const groupCode = groupParam?.trim().toUpperCase() || null;
  const promoCode = promoParam?.trim().toUpperCase() || null;

  let courseName: string | null = null;
  if (courseSlug) {
    try {
      const supabase = await createSupabaseServerClient();
      const { data } = await supabase
        .from("subjects")
        .select("name")
        .eq("slug", courseSlug)
        .maybeSingle();
      courseName = data?.name ?? null;
    } catch {
      courseName = null;
    }
  }

  return (
    <div className="page-wrap ref-page-wrap">
      <SubscribeClient
        courseSlug={courseSlug}
        courseName={courseName}
        streamParam={validStream}
        initialGroupCode={groupCode}
        initialPromoCode={promoCode}
      />
    </div>
  );
}
