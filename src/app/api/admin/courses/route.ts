import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";
import {
  inferStreamFromSlug,
  isAcademicStream,
  isMissingStreamColumnError,
  isValidSlug,
  slugifyCourseName,
} from "@/lib/streams";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { AcademicStream } from "@/lib/supabase/database.types";
import { publishStreamAnnouncement } from "@/lib/notifications";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function announceCourse(admin: AdminClient, course: { id: string; name: string; slug: string; stream: AcademicStream }) {
  try {
    return await publishStreamAnnouncement(admin, course.stream, {
      type: "new_course",
      title: `New course: ${course.name}`,
      message: `${course.name} is now available in the course catalog.`,
      href: `/subjects/${course.slug}`,
      eventKey: `new-course:${course.id}`,
    });
  } catch (error) {
    console.error("New course announcement failed:", error);
    return null;
  }
}

export async function GET() {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  const { admin } = check.context;
  const withStream = await admin
    .from("subjects")
    .select("id, name, slug, description, stream, created_at")
    .order("name");

  if (withStream.error) {
    if (!isMissingStreamColumnError(withStream.error)) {
      return NextResponse.json({ error: "Courses could not be loaded." }, { status: 503 });
    }
    const fallback = await admin
      .from("subjects")
      .select("id, name, slug, description, created_at")
      .order("name");
    if (fallback.error) {
      return NextResponse.json({ error: "Courses could not be loaded." }, { status: 503 });
    }
    return NextResponse.json(
      {
        courses: (fallback.data ?? []).map((row) => ({
          ...row,
          stream: inferStreamFromSlug(row.slug),
        })),
        streamColumnReady: false,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    {
      courses: withStream.data ?? [],
      streamColumnReady: true,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (!isRecord(body)) {
    return NextResponse.json({ error: "Invalid course payload." }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 100) {
    return NextResponse.json({ error: "Course name must be between 1 and 100 characters." }, { status: 400 });
  }

  const rawSlug = typeof body.slug === "string" && body.slug.trim() ? body.slug.trim().toLowerCase() : slugifyCourseName(name);
  if (!isValidSlug(rawSlug)) {
    return NextResponse.json(
      { error: "Course slug must contain only lowercase letters, numbers, and hyphens." },
      { status: 400 },
    );
  }

  const stream: AcademicStream = body.stream === undefined ? "natural-science" : isAcademicStream(body.stream) ? body.stream : "natural-science";
  if (body.stream !== undefined && !isAcademicStream(body.stream)) {
    return NextResponse.json({ error: "Stream must be natural-science, social-science, or both." }, { status: 400 });
  }

  const description = typeof body.description === "string" ? body.description.trim() || null : null;
  if (description && description.length > 400) {
    return NextResponse.json({ error: "Description must be 400 characters or fewer." }, { status: 400 });
  }

  let imageUrl: string | null = null;
  if (typeof body.imageUrl === "string" && body.imageUrl.trim()) {
    const trimmedUrl = body.imageUrl.trim();
    try {
      const parsed = new URL(trimmedUrl);
      if (parsed.protocol !== "https:") throw new Error("Must use HTTPS");
      imageUrl = trimmedUrl.slice(0, 2048);
    } catch {
      return NextResponse.json({ error: "Image URL must be a valid https:// URL." }, { status: 400 });
    }
  }

  const { admin } = check.context;
  const insertResult = await admin
    .from("subjects")
    .insert({ name, slug: rawSlug, description, stream, image_url: imageUrl })
    .select("id, name, slug, description, stream, image_url, created_at")
    .single();

  if (insertResult.error) {
    if (insertResult.error.code === "23505") {
      return NextResponse.json({ error: `A course with slug "${rawSlug}" already exists.` }, { status: 409 });
    }
    if (isMissingStreamColumnError(insertResult.error)) {
      const fallbackInsert = await admin
        .from("subjects")
        .insert({ name, slug: rawSlug, description })
        .select("id, name, slug, description, created_at")
        .single();
      if (fallbackInsert.error) {
        if (fallbackInsert.error.code === "23505") {
          return NextResponse.json({ error: `A course with slug "${rawSlug}" already exists.` }, { status: 409 });
        }
        return NextResponse.json({ error: "Course could not be created." }, { status: 503 });
      }
      const course = { ...fallbackInsert.data, stream: inferStreamFromSlug(fallbackInsert.data.slug) };
      const announcement = await announceCourse(admin, course);
      const warning = !announcement
        ? "Course created, but its announcement could not be saved. Apply the notifications migration."
        : announcement.failed > 0
          ? `${announcement.failed} Telegram announcement(s) could not be delivered.`
          : "Course created, but run the stream migration (npx supabase db push --remote) to persist custom stream assignments.";
      return NextResponse.json(
        {
          course,
          ...(announcement ? { announcement } : {}),
          warning,
        },
        { status: 201, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json({ error: "Course could not be created." }, { status: 503 });
  }

  const announcement = await announceCourse(admin, insertResult.data);
  const warning = !announcement
    ? "Course created, but its announcement could not be saved. Apply the notifications migration."
    : announcement.failed > 0
      ? `${announcement.failed} Telegram announcement(s) could not be delivered.`
      : undefined;
  return NextResponse.json(
    {
      course: insertResult.data,
      ...(announcement ? { announcement } : {}),
      ...(warning ? { warning } : {}),
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
