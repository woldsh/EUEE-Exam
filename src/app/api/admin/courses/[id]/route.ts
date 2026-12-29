import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";
import { isAcademicStream, isMissingStreamColumnError } from "@/lib/streams";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  const { id } = await params;
  if (!UUID_PATTERN.test(id)) {
    return NextResponse.json({ error: "Invalid course ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (!isRecord(body)) {
    return NextResponse.json({ error: "Invalid update payload." }, { status: 400 });
  }

  const updates: {
    name?: string;
    description?: string | null;
    stream?: "natural-science" | "social-science" | "both";
    image_url?: string | null;
  } = {};
  if (body.name !== undefined) {
    if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 100) {
      return NextResponse.json({ error: "Course name must be between 1 and 100 characters." }, { status: 400 });
    }
    updates.name = body.name.trim();
  }
  if (body.description !== undefined) {
    if (body.description !== null && (typeof body.description !== "string" || body.description.trim().length > 400)) {
      return NextResponse.json({ error: "Description must be 400 characters or fewer." }, { status: 400 });
    }
    updates.description = typeof body.description === "string" ? body.description.trim() || null : null;
  }
  if (body.stream !== undefined) {
    if (!isAcademicStream(body.stream)) {
      return NextResponse.json({ error: "Stream must be natural-science, social-science, or both." }, { status: 400 });
    }
    updates.stream = body.stream;
  }
  if (body.imageUrl !== undefined) {
    if (body.imageUrl === null || body.imageUrl === "") {
      updates.image_url = null;
    } else if (typeof body.imageUrl === "string") {
      const trimmedUrl = body.imageUrl.trim();
      if (!trimmedUrl) {
        updates.image_url = null;
      } else {
        try {
          const parsed = new URL(trimmedUrl);
          if (parsed.protocol !== "https:") throw new Error("Must use HTTPS");
          updates.image_url = trimmedUrl.slice(0, 2048);
        } catch {
          return NextResponse.json({ error: "Image URL must be a valid https:// URL." }, { status: 400 });
        }
      }
    } else {
      return NextResponse.json({ error: "imageUrl must be a valid https:// URL or null." }, { status: 400 });
    }
  }

  if (!Object.keys(updates).length) {
    return NextResponse.json({ error: "No valid fields to update." }, { status: 400 });
  }

  const { data, error } = await check.context.admin
    .from("subjects")
    .update(updates)
    .eq("id", id)
    .select("id, name, slug, description, stream, image_url")
    .maybeSingle();

  if (error) {
    if (isMissingStreamColumnError(error)) {
      return NextResponse.json(
        { error: "Run the stream database migration (npx supabase db push --remote) before changing a course stream." },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: "Course could not be updated." }, { status: 503 });
  }
  if (!data) {
    return NextResponse.json({ error: "Course not found." }, { status: 404 });
  }

  return NextResponse.json({ course: data }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  const { id } = await params;
  if (!UUID_PATTERN.test(id)) {
    return NextResponse.json({ error: "Invalid course ID." }, { status: 400 });
  }

  const { admin } = check.context;
  const { count, error: countError } = await admin
    .from("questions")
    .select("id", { count: "exact", head: true })
    .eq("subject_id", id);

  if (countError) {
    return NextResponse.json({ error: "Could not verify course questions." }, { status: 503 });
  }
  if ((count ?? 0) > 0) {
    return NextResponse.json(
      { error: `Cannot delete a course that still has ${count} question${count === 1 ? "" : "s"}.` },
      { status: 409 },
    );
  }

  const { error } = await admin.from("subjects").delete().eq("id", id);
  if (error) {
    return NextResponse.json(
      { error: "Course could not be deleted because it is referenced by existing records." },
      { status: 409 },
    );
  }

  return NextResponse.json({ deleted: true, id }, { headers: { "Cache-Control": "no-store" } });
}
