import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";
import {
  isAcademicStream,
  isMissingStreamColumnError,
  isValidSlug,
  slugifyCourseName,
} from "@/lib/streams";
import type { AcademicStream, Database } from "@/lib/supabase/database.types";

type QuestionRow = Database["public"]["Tables"]["questions"]["Insert"];
type RawQuestion = Record<string, unknown>;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_FILE_BYTES = 2_000_000;
const MAX_QUESTIONS = 500;

function isRecord(value: unknown): value is RawQuestion {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredText(value: unknown, field: string, index: number, max = 10_000) {
  if (typeof value !== "string" || !value.trim() || value.length > max) {
    throw new Error(`Question ${index + 1}: ${field} must be a non-empty string (up to ${max} characters).`);
  }
  return value.trim();
}

function optionalText(value: unknown, field: string, index: number, max = 10_000) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.length > max) {
    throw new Error(`Question ${index + 1}: ${field} must be text (up to ${max} characters).`);
  }
  return value.trim() || null;
}

export async function POST(request: Request) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_FILE_BYTES) {
    return NextResponse.json({ error: "The JSON payload is larger than 2 MB." }, { status: 413 });
  }

  let payload: unknown;
  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).byteLength > MAX_FILE_BYTES) {
      return NextResponse.json({ error: "The JSON payload is larger than 2 MB." }, { status: 413 });
    }
    payload = JSON.parse(text) as unknown;
  } catch {
    return NextResponse.json({ error: "Upload a valid JSON file." }, { status: 400 });
  }

  const wrapper = isRecord(payload) ? payload : null;
  const rawQuestions = Array.isArray(payload) ? payload : wrapper ? wrapper.questions : null;
  if (!Array.isArray(rawQuestions) || rawQuestions.length === 0 || rawQuestions.length > MAX_QUESTIONS) {
    return NextResponse.json(
      { error: `Provide between 1 and ${MAX_QUESTIONS} questions as an array or { "questions": [...] }.` },
      { status: 400 },
    );
  }

  // Optional target course override from the admin UI:
  // - subjectSlug: assign every question without its own override to an existing course
  // - courseName + stream: create the course if missing and assign all questions to it
  const overrideSlugRaw = wrapper && typeof wrapper.subjectSlug === "string" ? wrapper.subjectSlug.trim().toLowerCase() : "";
  const overrideCourseName = wrapper && typeof wrapper.courseName === "string" ? wrapper.courseName.trim() : "";
  const overrideStream: AcademicStream =
    wrapper && isAcademicStream(wrapper.stream) ? wrapper.stream : "natural-science";
  const overrideDescription =
    wrapper && typeof wrapper.courseDescription === "string" ? wrapper.courseDescription.trim() || null : null;

  const targetSlugOverride = overrideCourseName
    ? slugifyCourseName(overrideCourseName)
    : overrideSlugRaw || "";

  if (targetSlugOverride && !isValidSlug(targetSlugOverride)) {
    return NextResponse.json({ error: "Invalid target course name or slug." }, { status: 400 });
  }

  let rows: QuestionRow[];
  let resolvedSlugs: string[];
  try {
    resolvedSlugs = [];
    rows = rawQuestions.map((value, index) => {
      if (!isRecord(value)) throw new Error(`Question ${index + 1} must be an object.`);
      const options = value.options;
      if (!isRecord(options)) throw new Error(`Question ${index + 1}: options must contain A, B, C, and D.`);
      const correct = value.correct_answer;
      if (correct !== "A" && correct !== "B" && correct !== "C" && correct !== "D") {
        throw new Error(`Question ${index + 1}: correct_answer must be A, B, C, or D.`);
      }
      const difficulty = value.difficulty ?? "medium";
      if (difficulty !== "easy" && difficulty !== "medium" && difficulty !== "hard") {
        throw new Error(`Question ${index + 1}: difficulty must be easy, medium, or hard.`);
      }
      const questionNumber = value.question_number;
      if (
        questionNumber !== undefined &&
        questionNumber !== null &&
        (!Number.isInteger(questionNumber) || (questionNumber as number) < 1)
      ) {
        throw new Error(`Question ${index + 1}: question_number must be a positive integer.`);
      }

      const rawQuestionSlug =
        typeof value.subject_slug === "string" && value.subject_slug.trim()
          ? value.subject_slug.trim().toLowerCase()
          : "";
      const finalSlug = targetSlugOverride || rawQuestionSlug;
      if (!finalSlug || !isValidSlug(finalSlug)) {
        throw new Error(
          `Question ${index + 1}: provide a valid subject_slug in the JSON or select/enter a target course name.`,
        );
      }
      resolvedSlugs.push(finalSlug);

      const examId = optionalText(value.exam_id, "exam_id", index, 36);
      const topicId = optionalText(value.topic_id, "topic_id", index, 36);
      if (examId && !UUID_PATTERN.test(examId)) throw new Error(`Question ${index + 1}: exam_id must be a UUID or null.`);
      if (topicId && !UUID_PATTERN.test(topicId)) throw new Error(`Question ${index + 1}: topic_id must be a UUID or null.`);
      const imageUrl = optionalText(value.image_url, "image_url", index, 2048);
      if (imageUrl) {
        let parsed: URL;
        try {
          parsed = new URL(imageUrl);
        } catch {
          throw new Error(`Question ${index + 1}: image_url must be a valid HTTPS URL.`);
        }
        if (parsed.protocol !== "https:") throw new Error(`Question ${index + 1}: image_url must use HTTPS.`);
      }

      return {
        subject_id: "",
        exam_id: examId,
        topic_id: topicId,
        question_text: requiredText(value.question_text, "question_text", index),
        option_a: requiredText(options.A, "options.A", index, 4_000),
        option_b: requiredText(options.B, "options.B", index, 4_000),
        option_c: requiredText(options.C, "options.C", index, 4_000),
        option_d: requiredText(options.D, "options.D", index, 4_000),
        correct_answer: correct,
        explanation: optionalText(value.explanation, "explanation", index),
        image_url: imageUrl,
        difficulty,
        source: optionalText(value.source, "source", index, 500),
        question_number: typeof questionNumber === "number" ? questionNumber : null,
      };
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Question JSON is invalid." }, { status: 400 });
  }

  const { admin } = check.context;
  const uniqueSlugs = [...new Set(resolvedSlugs)];
  const subjectResult = await admin.from("subjects").select("id, slug").in("slug", uniqueSlugs);
  if (subjectResult.error) return NextResponse.json({ error: "Subjects could not be checked." }, { status: 503 });
  const subjectsBySlug = new Map((subjectResult.data ?? []).map((subject) => [subject.slug, subject.id]));

  let createdCourse: { id: string; name: string; slug: string; stream: AcademicStream } | null = null;
  if (overrideCourseName && targetSlugOverride && !subjectsBySlug.has(targetSlugOverride)) {
    const createResult = await admin
      .from("subjects")
      .insert({
        name: overrideCourseName,
        slug: targetSlugOverride,
        description: overrideDescription,
        stream: overrideStream,
      })
      .select("id, name, slug, stream")
      .single();

    if (createResult.error) {
      if (isMissingStreamColumnError(createResult.error)) {
        const fallbackCreate = await admin
          .from("subjects")
          .insert({
            name: overrideCourseName,
            slug: targetSlugOverride,
            description: overrideDescription,
          })
          .select("id, name, slug")
          .single();
        if (fallbackCreate.error) {
          return NextResponse.json({ error: "Could not create the new course before importing questions." }, { status: 503 });
        }
        subjectsBySlug.set(fallbackCreate.data.slug, fallbackCreate.data.id);
        createdCourse = { ...fallbackCreate.data, stream: overrideStream };
      } else {
        return NextResponse.json({ error: "Could not create the new course before importing questions." }, { status: 503 });
      }
    } else {
      subjectsBySlug.set(createResult.data.slug, createResult.data.id);
      createdCourse = createResult.data;
    }
  }

  for (const [index, slug] of resolvedSlugs.entries()) {
    if (!subjectsBySlug.has(slug)) {
      return NextResponse.json(
        { error: `Question ${index + 1}: course slug "${slug}" does not exist. Add it as a course first or enter a course name.` },
        { status: 400 },
      );
    }
  }

  const examIds = [...new Set(rows.flatMap((row) => (row.exam_id ? [row.exam_id] : [])))];
  if (examIds.length) {
    const result = await admin.from("exams").select("id").in("id", examIds);
    if (result.error) return NextResponse.json({ error: "Exams could not be checked." }, { status: 503 });
    const found = new Set((result.data ?? []).map((exam) => exam.id));
    const missing = examIds.find((id) => !found.has(id));
    if (missing) return NextResponse.json({ error: "One or more exam_id values do not match an existing exam." }, { status: 400 });
  }

  const topicIds = [...new Set(rows.flatMap((row) => (row.topic_id ? [row.topic_id] : [])))];
  const topicsById = new Map<string, string>();
  if (topicIds.length) {
    const result = await admin.from("topics").select("id, subject_id").in("id", topicIds);
    if (result.error) return NextResponse.json({ error: "Topics could not be checked." }, { status: 503 });
    for (const topic of result.data ?? []) topicsById.set(topic.id, topic.subject_id);
  }

  const topicMismatchIndex = rows.findIndex((row, index) => {
    const subjectId = subjectsBySlug.get(resolvedSlugs[index])!;
    return Boolean(row.topic_id && topicsById.get(row.topic_id) !== subjectId);
  });
  if (topicMismatchIndex >= 0) {
    return NextResponse.json(
      { error: `Question ${topicMismatchIndex + 1}: topic_id must belong to the selected course.` },
      { status: 400 },
    );
  }

  const finalRows: QuestionRow[] = rows.map((row, index) => ({
    ...row,
    subject_id: subjectsBySlug.get(resolvedSlugs[index])!,
  }));

  const { data, error } = await admin.from("questions").insert(finalRows).select("id");
  if (error) {
    return NextResponse.json(
      { error: "Questions were not imported. Check for duplicate exam question numbers and database constraints." },
      { status: 409 },
    );
  }

  return NextResponse.json(
    {
      imported: data?.length ?? 0,
      createdCourse,
      targetSlug: targetSlugOverride || (uniqueSlugs.length === 1 ? uniqueSlugs[0] : null),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
