import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";
import {
  isRecord,
  MAX_IMPORT_BYTES,
  parseAndNormalizeQuestions,
  titleFromSlug,
  type NormalizedImportQuestion,
} from "@/lib/questions/normalize-import";
import {
  inferStreamFromSlug,
  isAcademicStream,
  isMissingStreamColumnError,
  isValidSlug,
  slugifyCourseName,
} from "@/lib/streams";
import type { AcademicStream, Database } from "@/lib/supabase/database.types";

type QuestionRow = Database["public"]["Tables"]["questions"]["Insert"];

export async function POST(request: Request) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_IMPORT_BYTES) {
    return NextResponse.json({ error: "The JSON payload is larger than 2 MB." }, { status: 413 });
  }

  let payload: unknown;
  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).byteLength > MAX_IMPORT_BYTES) {
      return NextResponse.json({ error: "The JSON payload is larger than 2 MB." }, { status: 413 });
    }
    payload = JSON.parse(text) as unknown;
  } catch {
    return NextResponse.json({ error: "Upload a valid JSON file." }, { status: 400 });
  }

  const wrapper = isRecord(payload) ? payload : null;
  const overrideSlugRaw =
    wrapper && typeof wrapper.subjectSlug === "string" ? wrapper.subjectSlug.trim().toLowerCase() : "";
  const overrideCourseName =
    wrapper && typeof wrapper.courseName === "string" ? wrapper.courseName.trim() : "";
  const overrideStream: AcademicStream | null =
    wrapper && isAcademicStream(wrapper.stream) ? wrapper.stream : null;
  const overrideDescription =
    wrapper && typeof wrapper.courseDescription === "string"
      ? wrapper.courseDescription.trim() || null
      : null;

  const targetSlugOverride = overrideCourseName
    ? slugifyCourseName(overrideCourseName)
    : overrideSlugRaw || "";

  if (targetSlugOverride && !isValidSlug(targetSlugOverride)) {
    return NextResponse.json({ error: "Invalid target course name or slug." }, { status: 400 });
  }

  let normalizedQuestions: NormalizedImportQuestion[];
  try {
    normalizedQuestions = parseAndNormalizeQuestions(payload).questions;
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Question JSON is invalid." },
      { status: 400 },
    );
  }

  // Resolve target course slug + name per question.
  let resolvedTargets: { slug: string; name: string; stream: AcademicStream }[];
  try {
    resolvedTargets = normalizedQuestions.map((question, index) => {
      const slug = targetSlugOverride || question.subjectSlug;
      if (!slug || !isValidSlug(slug)) {
        throw new Error(
          `Question ${index + 1}: provide a "subject" / "subject_slug" in the JSON or select/enter a target course name.`,
        );
      }
      const name = overrideCourseName || question.subjectName || titleFromSlug(slug);
      const stream: AcademicStream = overrideStream ?? question.inferredStream ?? inferStreamFromSlug(slug);
      return { slug, name, stream };
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Invalid target course." },
      { status: 400 },
    );
  }

  const { admin } = check.context;
  const uniqueSlugs = [...new Set(resolvedTargets.map((target) => target.slug))];

  const subjectResult = await admin.from("subjects").select("id, slug, name").in("slug", uniqueSlugs);
  if (subjectResult.error) {
    return NextResponse.json({ error: "Courses could not be checked." }, { status: 503 });
  }

  const subjectsBySlug = new Map((subjectResult.data ?? []).map((subject) => [subject.slug, subject.id]));
  const createdCourses: { id: string; name: string; slug: string; stream: AcademicStream }[] = [];

  // Auto-create any missing course (whether specified via courseName or JSON "subject" field).
  for (const slug of uniqueSlugs) {
    if (subjectsBySlug.has(slug)) continue;
    const sample = resolvedTargets.find((target) => target.slug === slug)!;
    const createResult = await admin
      .from("subjects")
      .insert({
        name: sample.name,
        slug,
        description: overrideDescription,
        stream: sample.stream,
      })
      .select("id, name, slug, stream")
      .single();

    if (createResult.error) {
      if (isMissingStreamColumnError(createResult.error)) {
        const fallbackCreate = await admin
          .from("subjects")
          .insert({
            name: sample.name,
            slug,
            description: overrideDescription,
          })
          .select("id, name, slug")
          .single();
        if (fallbackCreate.error) {
          return NextResponse.json(
            { error: `Could not create course "${sample.name}" before importing questions.` },
            { status: 503 },
          );
        }
        subjectsBySlug.set(fallbackCreate.data.slug, fallbackCreate.data.id);
        createdCourses.push({ ...fallbackCreate.data, stream: sample.stream });
      } else {
        return NextResponse.json(
          { error: `Could not create course "${sample.name}" before importing questions.` },
          { status: 503 },
        );
      }
    } else {
      subjectsBySlug.set(createResult.data.slug, createResult.data.id);
      createdCourses.push(createResult.data);
    }
  }

  // Validate explicit exam UUIDs if provided.
  const examIds = [...new Set(normalizedQuestions.flatMap((q) => (q.examId ? [q.examId] : [])))];
  if (examIds.length) {
    const result = await admin.from("exams").select("id").in("id", examIds);
    if (result.error) return NextResponse.json({ error: "Exams could not be checked." }, { status: 503 });
    const found = new Set((result.data ?? []).map((exam) => exam.id));
    const missing = examIds.find((id) => !found.has(id));
    if (missing) {
      return NextResponse.json({ error: "One or more exam_id values do not match an existing exam." }, { status: 400 });
    }
  }

  // Validate explicit topic UUIDs if provided.
  const explicitTopicIds = [...new Set(normalizedQuestions.flatMap((q) => (q.topicId ? [q.topicId] : [])))];
  const topicsById = new Map<string, string>();
  if (explicitTopicIds.length) {
    const result = await admin.from("topics").select("id, subject_id").in("id", explicitTopicIds);
    if (result.error) return NextResponse.json({ error: "Topics could not be checked." }, { status: 503 });
    for (const topic of result.data ?? []) topicsById.set(topic.id, topic.subject_id);
  }

  for (const [index, question] of normalizedQuestions.entries()) {
    const subjectId = subjectsBySlug.get(resolvedTargets[index].slug)!;
    if (question.topicId && topicsById.get(question.topicId) !== subjectId) {
      return NextResponse.json(
        { error: `Question ${index + 1}: topic_id must belong to the selected course.` },
        { status: 400 },
      );
    }
  }

  // Auto-resolve or create named topics from JSON "topic" string fields (e.g. "Fiscal Policy").
  const namedTopicCache = new Map<string, string>(); // key: `${subjectId}:${topicSlug}` -> topicId
  const neededTopicPairs = new Map<string, { subjectId: string; name: string; slug: string }>();

  for (const [index, question] of normalizedQuestions.entries()) {
    if (question.topicId || !question.topicName) continue;
    const topicSlug = slugifyCourseName(question.topicName);
    if (!topicSlug) continue;
    const subjectId = subjectsBySlug.get(resolvedTargets[index].slug)!;
    const key = `${subjectId}:${topicSlug}`;
    if (!neededTopicPairs.has(key)) {
      neededTopicPairs.set(key, { subjectId, name: question.topicName, slug: topicSlug });
    }
  }

  if (neededTopicPairs.size > 0) {
    const subjectIds = [...new Set([...neededTopicPairs.values()].map((item) => item.subjectId))];
    const existingTopics = await admin.from("topics").select("id, subject_id, slug").in("subject_id", subjectIds);
    if (!existingTopics.error) {
      for (const topic of existingTopics.data ?? []) {
        namedTopicCache.set(`${topic.subject_id}:${topic.slug}`, topic.id);
      }
    }

    const toInsert = [...neededTopicPairs.entries()]
      .filter(([key]) => !namedTopicCache.has(key))
      .map(([, item]) => ({ subject_id: item.subjectId, name: item.name, slug: item.slug }));

    if (toInsert.length > 0) {
      const inserted = await admin
        .from("topics")
        .upsert(toInsert, { onConflict: "subject_id,slug" })
        .select("id, subject_id, slug");
      if (!inserted.error) {
        for (const topic of inserted.data ?? []) {
          namedTopicCache.set(`${topic.subject_id}:${topic.slug}`, topic.id);
        }
      }
    }
  }

  const finalRows: QuestionRow[] = normalizedQuestions.map((question, index) => {
    const subjectId = subjectsBySlug.get(resolvedTargets[index].slug)!;
    let topicId = question.topicId;
    if (!topicId && question.topicName) {
      const topicSlug = slugifyCourseName(question.topicName);
      if (topicSlug) topicId = namedTopicCache.get(`${subjectId}:${topicSlug}`) ?? null;
    }

    return {
      subject_id: subjectId,
      exam_id: question.examId,
      topic_id: topicId,
      question_text: question.questionText,
      option_a: question.options.A,
      option_b: question.options.B,
      option_c: question.options.C,
      option_d: question.options.D,
      correct_answer: question.correctAnswer,
      explanation: question.explanation,
      image_url: question.imageUrl,
      difficulty: question.difficulty,
      source: question.source,
      question_number: question.questionNumber,
    };
  });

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
      createdCourse: createdCourses[0] ?? null,
      createdCourses,
      targetSlug: targetSlugOverride || (uniqueSlugs.length === 1 ? uniqueSlugs[0] : null),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
