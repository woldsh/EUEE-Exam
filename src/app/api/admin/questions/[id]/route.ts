import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";
import { slugifyCourseName } from "@/lib/streams";
import type { Database } from "@/lib/supabase/database.types";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateHttpsImage(raw: unknown): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === null || raw === "") return { ok: true, value: null };
  if (typeof raw !== "string") return { ok: false, error: "Image URL must be a valid https:// URL." };
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  if (trimmed.length > 2048) return { ok: false, error: "Image URL is too long." };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") {
      return { ok: false, error: "Image URL must start with https://." };
    }
    return { ok: true, value: trimmed };
  } catch {
    return { ok: false, error: "Image URL must be a valid https:// URL." };
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  const { id } = await params;
  if (!UUID_PATTERN.test(id)) {
    return NextResponse.json({ error: "Invalid question ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (!isRecord(body)) {
    return NextResponse.json({ error: "Invalid question payload." }, { status: 400 });
  }

  const { admin } = check.context;
  const existingRes = await admin.from("questions").select("id, subject_id").eq("id", id).maybeSingle();
  if (existingRes.error) {
    return NextResponse.json({ error: "Could not look up question." }, { status: 503 });
  }
  if (!existingRes.data) {
    return NextResponse.json({ error: "Question not found." }, { status: 404 });
  }

  const updates: Database["public"]["Tables"]["questions"]["Update"] = {};
  let effectiveSubjectId = existingRes.data.subject_id;

  if (body.subjectId !== undefined) {
    if (typeof body.subjectId !== "string" || !UUID_PATTERN.test(body.subjectId)) {
      return NextResponse.json({ error: "Invalid course ID." }, { status: 400 });
    }
    updates.subject_id = body.subjectId;
    effectiveSubjectId = body.subjectId;
  }

  if (body.examId !== undefined) {
    if (body.examId === null || body.examId === "") {
      updates.exam_id = null;
    } else if (typeof body.examId === "string" && UUID_PATTERN.test(body.examId)) {
      updates.exam_id = body.examId;
    } else {
      return NextResponse.json({ error: "Invalid exam ID." }, { status: 400 });
    }
  }

  if (body.questionText !== undefined) {
    if (typeof body.questionText !== "string" || !body.questionText.trim() || body.questionText.trim().length > 10000) {
      return NextResponse.json({ error: "Question text must be between 1 and 10,000 characters." }, { status: 400 });
    }
    updates.question_text = body.questionText.trim();
  }

  if (body.options !== undefined) {
    if (!isRecord(body.options)) {
      return NextResponse.json({ error: "Options must include A, B, C, and D." }, { status: 400 });
    }
    const readOption = (letter: "A" | "B" | "C" | "D") => {
      const val = (body.options as Record<string, unknown>)[letter];
      if (typeof val !== "string" || !val.trim() || val.trim().length > 4000) {
        return null;
      }
      return val.trim();
    };
    const optA = readOption("A");
    const optB = readOption("B");
    const optC = readOption("C");
    const optD = readOption("D");
    if (!optA || !optB || !optC || !optD) {
      return NextResponse.json({ error: "Options A, B, C, and D must be non-empty (up to 4,000 characters)." }, { status: 400 });
    }
    updates.option_a = optA;
    updates.option_b = optB;
    updates.option_c = optC;
    updates.option_d = optD;
  }

  if (body.correctAnswer !== undefined) {
    const ans = typeof body.correctAnswer === "string" ? body.correctAnswer.trim().toUpperCase() : "";
    if (ans !== "A" && ans !== "B" && ans !== "C" && ans !== "D") {
      return NextResponse.json({ error: "Correct answer must be A, B, C, or D." }, { status: 400 });
    }
    updates.correct_answer = ans;
  }

  if (body.explanation !== undefined) {
    if (body.explanation === null || body.explanation === "") {
      updates.explanation = null;
    } else if (typeof body.explanation === "string" && body.explanation.trim().length <= 10000) {
      updates.explanation = body.explanation.trim() || null;
    } else {
      return NextResponse.json({ error: "Explanation must be 10,000 characters or fewer." }, { status: 400 });
    }
  }

  if (body.imageUrl !== undefined) {
    const imgCheck = validateHttpsImage(body.imageUrl);
    if (!imgCheck.ok) return NextResponse.json({ error: imgCheck.error }, { status: 400 });
    updates.image_url = imgCheck.value;
  }

  if (body.difficulty !== undefined) {
    const diff = typeof body.difficulty === "string" ? body.difficulty.trim().toLowerCase() : "";
    if (diff !== "easy" && diff !== "medium" && diff !== "hard") {
      return NextResponse.json({ error: "Difficulty must be easy, medium, or hard." }, { status: 400 });
    }
    updates.difficulty = diff;
  }

  if (body.source !== undefined) {
    if (body.source === null || body.source === "") {
      updates.source = null;
    } else if (typeof body.source === "string" && body.source.trim().length <= 500) {
      updates.source = body.source.trim() || null;
    } else {
      return NextResponse.json({ error: "Source must be 500 characters or fewer." }, { status: 400 });
    }
  }

  if (body.questionNumber !== undefined) {
    if (body.questionNumber === null || body.questionNumber === "") {
      updates.question_number = null;
    } else {
      const num = Number(body.questionNumber);
      if (!Number.isInteger(num) || num < 1 || num > 5000) {
        return NextResponse.json({ error: "Question number must be a positive integer." }, { status: 400 });
      }
      updates.question_number = num;
    }
  }

  if (body.topicName !== undefined) {
    const topicName = typeof body.topicName === "string" ? body.topicName.trim() : "";
    if (!topicName) {
      updates.topic_id = null;
    } else if (topicName.length > 120) {
      return NextResponse.json({ error: "Topic name must be 120 characters or fewer." }, { status: 400 });
    } else {
      const topicSlug = slugifyCourseName(topicName);
      if (topicSlug) {
        const existingTopic = await admin
          .from("topics")
          .select("id")
          .eq("subject_id", effectiveSubjectId)
          .eq("slug", topicSlug)
          .maybeSingle();

        if (existingTopic.data?.id) {
          updates.topic_id = existingTopic.data.id;
        } else {
          const inserted = await admin
            .from("topics")
            .insert({ subject_id: effectiveSubjectId, name: topicName, slug: topicSlug })
            .select("id")
            .maybeSingle();
          if (inserted.data?.id) updates.topic_id = inserted.data.id;
        }
      }
    }
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "No valid fields to update." }, { status: 400 });
  }

  updates.updated_at = new Date().toISOString();

  const updated = await admin
    .from("questions")
    .update(updates)
    .eq("id", id)
    .select(
      "id, subject_id, exam_id, topic_id, question_text, option_a, option_b, option_c, option_d, correct_answer, explanation, image_url, difficulty, source, question_number, updated_at",
    )
    .maybeSingle();

  if (updated.error || !updated.data) {
    return NextResponse.json({ error: "Could not save question changes." }, { status: 503 });
  }

  return NextResponse.json({ question: updated.data }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  const { id } = await params;
  if (!UUID_PATTERN.test(id)) {
    return NextResponse.json({ error: "Invalid question ID." }, { status: 400 });
  }

  const { error } = await check.context.admin.from("questions").delete().eq("id", id);
  if (error) {
    return NextResponse.json({ error: "Question could not be deleted." }, { status: 503 });
  }

  return NextResponse.json({ deleted: true, id }, { headers: { "Cache-Control": "no-store" } });
}
