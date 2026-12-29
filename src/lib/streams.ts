import type { AcademicStream } from "@/lib/supabase/database.types";

export type StreamSlug = "natural-science" | "social-science";

export type StreamDefinition = {
  slug: StreamSlug;
  name: string;
  shortName: string;
  tagline: string;
  image: string;
  icon: string;
};

export const STREAMS: readonly StreamDefinition[] = [
  {
    slug: "natural-science",
    name: "Natural Science",
    shortName: "Natural",
    tagline: "Math, Physics, Chemistry, Biology & more",
    image: "/images/natural-science.jpg",
    icon: "🔬",
  },
  {
    slug: "social-science",
    name: "Social Science",
    shortName: "Social",
    tagline: "History, Geography, Economics & more",
    image: "/images/social-science.jpg",
    icon: "🌍",
  },
] as const;

export const STREAM_OPTIONS: { value: AcademicStream; label: string }[] = [
  { value: "natural-science", label: "Natural Science" },
  { value: "social-science", label: "Social Science" },
  { value: "both", label: "Both Streams" },
];

export function isStreamSlug(value: string): value is StreamSlug {
  return value === "natural-science" || value === "social-science";
}

export function isAcademicStream(value: unknown): value is AcademicStream {
  return value === "natural-science" || value === "social-science" || value === "both";
}

export function getStreamDefinition(slug: string): StreamDefinition | null {
  return STREAMS.find((stream) => stream.slug === slug) ?? null;
}

export function getStreamLabel(stream: AcademicStream): string {
  if (stream === "natural-science") return "Natural Science";
  if (stream === "social-science") return "Social Science";
  return "Both Streams";
}

export function inferStreamFromSlug(slug: string): AcademicStream {
  const normalized = slug.toLowerCase();
  if (
    ["english", "sat", "scholastic-aptitude-test", "civics", "civics-and-ethical-education", "aptitude"].includes(
      normalized,
    )
  ) {
    return "both";
  }
  if (
    ["history", "geography", "economics", "mathematics-social", "social-mathematics", "social-math"].includes(
      normalized,
    )
  ) {
    return "social-science";
  }
  return "natural-science";
}

export function courseBelongsToStream(courseStream: AcademicStream, stream: StreamSlug): boolean {
  return courseStream === "both" || courseStream === stream;
}

export function slugifyCourseName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length <= 80;
}

export function isMissingStreamColumnError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.code === "42703" || Boolean(error.message?.includes("stream"));
}
