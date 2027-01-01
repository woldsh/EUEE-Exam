import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";
import { buildBaseExamName, monthNameToNumber, parseSourceMetadata } from "@/lib/exams";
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
import { publishStreamAnnouncement } from "@/lib/notifications";

type QuestionRow = Database["public"]["Tables"]["questions"]["Insert"];
type CreatedExamSummary = {
  id: string;
  name: string;
  year: number;
  month: number | null;
  count: number;
  courseName: string;
  courseSlug: string;
  stream: AcademicStream;
};

async function createUniqueExam(
  admin: ReturnType<typeof requireAdmin> extends Promise<infer R>
    ? R extends { ok: true; context: infer C }
      ? C extends { admin: infer A }
        ? A
        : never
      : never
    : never,
  {
    baseName,
    year,
    month,
    description,
    durationMinutes,
  }: {
    baseName: string;
    year: number;
    month: number | null;
    description: string | null;
    durationMinutes: number;
  },
): Promise<{ id: string; name: string; year: number; month: number | null }> {
  const existing = await admin
    .from("exams")
    .select("name, month")
    .eq("year", year);

  const takenNames = new Set<string>();
  const targetMonthKey = month ?? 0;
  for (const row of existing.data ?? []) {
    if ((row.month ?? 0) === targetMonthKey) {
      takenNames.add(row.name.trim().toLowerCase());
    }
  }

  let candidateName = baseName.trim().slice(0, 120) || "National EUEE Exam";
  let setNumber = 2;
  while (takenNames.has(candidateName.toLowerCase()) && setNumber <= 500) {
    const suffix = ` (Set ${setNumber})`;
    candidateName = `${baseName.trim().slice(0, 120 - suffix.length)}${suffix}`;
    setNumber += 1;
  }

  // Retry once on rare concurrent unique constraint collision.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const inserted = await admin
      .from("exams")
      .insert({
        name: candidateName,
        year,
        month,
        description,
        duration_minutes: durationMinutes,
      })
      .select("id, name, year, month, duration_minutes")
      .single();

    if (!inserted.error && inserted.data) {
      return inserted.data;
    }
    if (inserted.error?.code !== "23505") {
      throw new Error("Could not create a separate exam paper for this upload.");
    }
    takenNames.add(candidateName.toLowerCase());
    while (takenNames.has(candidateName.toLowerCase()) && setNumber <= 500) {
      const suffix = ` (Set ${setNumber})`;
      candidateName = `${baseName.trim().slice(0, 120 - suffix.length)}${suffix}`;
      setNumber += 1;
    }
  }

  throw new Error("Could not allocate a unique exam set name.");
}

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
  const customExamTitle =
    wrapper && typeof wrapper.examTitle === "string" ? wrapper.examTitle.trim() || null : null;
  const rawDuration = wrapper && wrapper.durationMinutes !== undefined ? Number(wrapper.durationMinutes) : 180;
  const durationMinutes =
    Number.isInteger(rawDuration) && rawDuration >= 1 && rawDuration <= 600 ? rawDuration : 180;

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

  // Validate explicit exam UUIDs if provided in JSON.
  const explicitExamIds = [...new Set(normalizedQuestions.flatMap((q) => (q.examId ? [q.examId] : [])))];
  if (explicitExamIds.length) {
    const result = await admin.from("exams").select("id").in("id", explicitExamIds);
    if (result.error) return NextResponse.json({ error: "Exams could not be checked." }, { status: 503 });
    const found = new Set((result.data ?? []).map((exam) => exam.id));
    const missing = explicitExamIds.find((id) => !found.has(id));
    if (missing) {
      return NextResponse.json({ error: "One or more exam_id values do not match an existing exam." }, { status: 400 });
    }
  }

  // Create a BRAND-NEW separate `public.exams` row per upload batch (grouped by course + year + month + source)
  // so two JSON uploads with the same year (e.g., 85 + 85 questions) NEVER merge into 170!
  const assignedExamIdByIndex = new Map<number, string>();
  const assignedSourceByIndex = new Map<number, string>();
  const createdExams: CreatedExamSummary[] = [];
  const batchExamGroups = new Map<
    string,
    {
      indices: number[];
      courseName: string;
      year: number | null;
      monthLabel: string | null;
      monthNumber: number | null;
      source: string | null;
    }
  >();

  for (const [index, question] of normalizedQuestions.entries()) {
    if (question.examId) {
      assignedExamIdByIndex.set(index, question.examId);
      continue;
    }
    const parsedSource = question.source ? parseSourceMetadata(question.source) : null;
    const year = question.year ?? parsedSource?.year ?? null;
    const monthLabel = question.month ?? parsedSource?.monthLabel ?? null;
    const monthNumber = monthNameToNumber(monthLabel);
    const slug = resolvedTargets[index].slug;
    const groupKey = `${slug}|${year ?? "none"}|${monthNumber ?? monthLabel ?? "none"}|${question.source ?? ""}`;

    const existingGroup = batchExamGroups.get(groupKey);
    if (existingGroup) {
      existingGroup.indices.push(index);
    } else {
      batchExamGroups.set(groupKey, {
        indices: [index],
        courseName: resolvedTargets[index].name,
        year,
        monthLabel,
        monthNumber,
        source: question.source,
      });
    }
  }

  try {
    for (const group of batchExamGroups.values()) {
      if (group.year !== null) {
        const baseName = buildBaseExamName({
          customTitle: customExamTitle,
          source: group.source,
          monthLabel: group.monthLabel,
          monthNumber: group.monthNumber,
          courseName: group.courseName,
        });
        const createdExam = await createUniqueExam(admin, {
          baseName,
          year: group.year,
          month: group.monthNumber,
          description: `${group.indices.length} questions · ${group.courseName}${group.source ? ` · ${group.source}` : ""}`,
          durationMinutes,
        });
        const target = resolvedTargets[group.indices[0]];
        createdExams.push({
          ...createdExam,
          count: group.indices.length,
          courseName: target.name,
          courseSlug: target.slug,
          stream: target.stream,
        });
        for (const index of group.indices) {
          assignedExamIdByIndex.set(index, createdExam.id);
        }
      } else {
        // Fallback when JSON has no year: still ensure a unique source label per upload so sets never merge.
        const baseSource = customExamTitle || group.source || `${group.courseName} Exam`;
        const slug = resolvedTargets[group.indices[0]].slug;
        const subjectId = subjectsBySlug.get(slug)!;
        const existingSourcesRes = await admin
          .from("questions")
          .select("source")
          .eq("subject_id", subjectId)
          .is("exam_id", null)
          .not("source", "is", null);

        const usedSources = new Set(
          (existingSourcesRes.data ?? []).map((row) => (row.source ?? "").trim().toLowerCase()),
        );
        let uniqueSource = baseSource.trim();
        let setNumber = 2;
        while (usedSources.has(uniqueSource.toLowerCase()) && setNumber <= 500) {
          uniqueSource = `${baseSource.trim()} (Set ${setNumber})`;
          setNumber += 1;
        }
        for (const index of group.indices) {
          assignedSourceByIndex.set(index, uniqueSource);
        }
      }
    }
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not prepare separate exam record." },
      { status: 503 },
    );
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
  const namedTopicCache = new Map<string, string>();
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

  // Ensure question_number uniqueness inside each newly assigned exam_id so uploads never hit 409 conflicts.
  const usedNumbersByExam = new Map<string, Set<number>>();
  const finalRows: QuestionRow[] = normalizedQuestions.map((question, index) => {
    const subjectId = subjectsBySlug.get(resolvedTargets[index].slug)!;
    const examId = assignedExamIdByIndex.get(index) ?? null;
    const finalSource = assignedSourceByIndex.get(index) ?? question.source;

    let topicId = question.topicId;
    if (!topicId && question.topicName) {
      const topicSlug = slugifyCourseName(question.topicName);
      if (topicSlug) topicId = namedTopicCache.get(`${subjectId}:${topicSlug}`) ?? null;
    }

    let questionNumber = question.questionNumber;
    if (examId) {
      let used = usedNumbersByExam.get(examId);
      if (!used) {
        used = new Set<number>();
        usedNumbersByExam.set(examId, used);
      }
      if (questionNumber === null || used.has(questionNumber)) {
        let nextNum = 1;
        while (used.has(nextNum)) nextNum += 1;
        questionNumber = nextNum;
      }
      used.add(questionNumber);
    }

    return {
      subject_id: subjectId,
      exam_id: examId,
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
      source: finalSource,
      question_number: questionNumber,
    };
  });

  const { data, error } = await admin.from("questions").insert(finalRows).select("id");
  if (error) {
    return NextResponse.json(
      { error: "Questions were not imported. Check for duplicate exam question numbers and database constraints." },
      { status: 409 },
    );
  }

  let announcementsFailed = false;
  const announcementCounts = { notifications: 0, telegramSent: 0, telegramFailed: 0 };
  for (const course of createdCourses) {
    try {
      const result = await publishStreamAnnouncement(admin, course.stream, {
        type: "new_course",
        title: `New course: ${course.name}`,
        message: `${course.name} is now available in the course catalog.`,
        href: `/subjects/${course.slug}`,
        eventKey: `new-course:${course.id}`,
      });
      announcementCounts.notifications += result.notified;
      announcementCounts.telegramSent += result.sent;
      announcementCounts.telegramFailed += result.failed;
      if (result.failed > 0) announcementsFailed = true;
    } catch (announcementError) {
      announcementsFailed = true;
      console.error("New course announcement failed:", announcementError);
    }
  }
  for (const exam of createdExams) {
    try {
      const examHref = `/subjects/${exam.courseSlug}/exams${exam.stream === "both" ? "" : `?stream=${exam.stream}`}`;
      const result = await publishStreamAnnouncement(admin, exam.stream, {
        type: "new_exam",
        title: `New exam paper: ${exam.name}`,
        message: `${exam.name} for ${exam.courseName} is now available to practice.`,
        href: examHref,
        eventKey: `new-exam:${exam.id}`,
      });
      announcementCounts.notifications += result.notified;
      announcementCounts.telegramSent += result.sent;
      announcementCounts.telegramFailed += result.failed;
      if (result.failed > 0) announcementsFailed = true;
    } catch (announcementError) {
      announcementsFailed = true;
      console.error("New exam announcement failed:", announcementError);
    }
  }

  return NextResponse.json(
    {
      imported: data?.length ?? 0,
      createdCourse: createdCourses[0] ?? null,
      createdCourses,
      createdExams,
      targetSlug: targetSlugOverride || (uniqueSlugs.length === 1 ? uniqueSlugs[0] : null),
      announcements: announcementCounts,
      ...(announcementsFailed
        ? { warning: "Import succeeded, but one or more announcements could not be saved. Check the notifications migration and logs." }
        : {}),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
