import { inferStreamFromSlug, isAcademicStream, isMissingStreamColumnError } from "@/lib/streams";
import type { AcademicStream } from "@/lib/supabase/database.types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type CatalogCourse = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  stream: AcademicStream;
  imageUrl: string | null;
  questionCount: number;
};

type RawSubjectRow = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  stream?: string | null;
  image_url?: string | null;
};

export async function loadCatalogCourses(): Promise<{ courses: CatalogCourse[]; unavailable: boolean }> {
  try {
    const supabase = await createSupabaseServerClient();

    let rows: RawSubjectRow[] | null = null;
    const withStream = await supabase
      .from("subjects")
      .select("id, name, slug, description, stream, image_url")
      .order("name");

    if (withStream.error) {
      if (!isMissingStreamColumnError(withStream.error) && !withStream.error.message?.includes("image_url")) {
        return { courses: [], unavailable: true };
      }
      const withoutImage = await supabase
        .from("subjects")
        .select("id, name, slug, description, stream")
        .order("name");
      if (!withoutImage.error) {
        rows = withoutImage.data ?? [];
      } else {
        const withoutStream = await supabase
          .from("subjects")
          .select("id, name, slug, description")
          .order("name");
        if (withoutStream.error) {
          return { courses: [], unavailable: true };
        }
        rows = withoutStream.data ?? [];
      }
    } else {
      rows = withStream.data ?? [];
    }

    const questionCounts = new Map<string, number>();
    for (let offset = 0; ; offset += 1_000) {
      const questionsResult = await supabase
        .from("questions")
        .select("subject_id")
        .order("id")
        .range(offset, offset + 999);
      if (questionsResult.error) break;
      const data = questionsResult.data ?? [];
      for (const row of data) {
        questionCounts.set(row.subject_id, (questionCounts.get(row.subject_id) ?? 0) + 1);
      }
      if (data.length < 1_000) break;
    }

    const courses: CatalogCourse[] = rows.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description,
      stream: isAcademicStream(row.stream) ? row.stream : inferStreamFromSlug(row.slug),
      imageUrl: row.image_url ?? null,
      questionCount: questionCounts.get(row.id) ?? 0,
    }));

    return { courses, unavailable: false };
  } catch {
    return { courses: [], unavailable: true };
  }
}
