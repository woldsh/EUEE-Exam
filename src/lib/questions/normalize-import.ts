import { inferStreamFromSlug, isValidSlug, slugifyCourseName } from "@/lib/streams";
import type { AcademicStream } from "@/lib/supabase/database.types";

export type AnswerLetter = "A" | "B" | "C" | "D";
export type DifficultyLevel = "easy" | "medium" | "hard";

export type NormalizedImportQuestion = {
  questionText: string;
  options: Record<AnswerLetter, string>;
  correctAnswer: AnswerLetter;
  explanation: string | null;
  imageUrl: string | null;
  difficulty: DifficultyLevel;
  source: string | null;
  questionNumber: number | null;
  subjectName: string | null;
  subjectSlug: string | null;
  inferredStream: AcademicStream | null;
  examId: string | null;
  topicId: string | null;
  topicName: string | null;
  year: number | null;
  month: string | null;
  externalId: string | null;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const MAX_IMPORT_QUESTIONS = 500;
export const MAX_IMPORT_BYTES = 2_000_000;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function extractTrailingNumber(value: string | null): number | null {
  if (!value) return null;
  const match = value.match(/(\d+)$/);
  if (!match) return null;
  const num = Number.parseInt(match[1], 10);
  return Number.isInteger(num) && num >= 1 ? num : null;
}

function formatMonth(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 12) {
    return new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" }).format(
      new Date(Date.UTC(2020, value - 1, 1)),
    );
  }
  return null;
}

function normalizeAnswer(value: unknown, index: number): AnswerLetter {
  if (typeof value !== "string") {
    throw new Error(`Question ${index + 1}: correct_answer / correctAnswer must be A, B, C, or D.`);
  }
  const upper = value.trim().toUpperCase();
  if (upper !== "A" && upper !== "B" && upper !== "C" && upper !== "D") {
    throw new Error(`Question ${index + 1}: correct_answer / correctAnswer must be A, B, C, or D.`);
  }
  return upper;
}

function normalizeDifficulty(value: unknown, index: number): DifficultyLevel {
  if (value === undefined || value === null || value === "") return "medium";
  if (typeof value !== "string") {
    throw new Error(`Question ${index + 1}: difficulty must be easy, medium, or hard.`);
  }
  const lower = value.trim().toLowerCase();
  if (lower !== "easy" && lower !== "medium" && lower !== "hard") {
    throw new Error(`Question ${index + 1}: difficulty must be easy, medium, or hard.`);
  }
  return lower;
}

function normalizeImageUrl(value: unknown, index: number): string | null {
  const url = readString(value);
  if (!url) return null;
  if (url.length > 2048) {
    throw new Error(`Question ${index + 1}: image URL is too long.`);
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Question ${index + 1}: image URL must be a valid HTTPS URL.`);
  }
  if (parsed.protocol !== "https:") {
    throw new Error(`Question ${index + 1}: image URL must use HTTPS.`);
  }
  return url;
}

function normalizeOptions(value: unknown, index: number): Record<AnswerLetter, string> {
  if (!isRecord(value)) {
    throw new Error(`Question ${index + 1}: options must contain A, B, C, and D.`);
  }

  const pick = (letter: AnswerLetter) => {
    const raw = value[letter] ?? value[letter.toLowerCase()];
    const text = readString(raw);
    if (!text || text.length > 4_000) {
      throw new Error(`Question ${index + 1}: options.${letter} must be a non-empty string (up to 4000 characters).`);
    }
    return text;
  };

  return {
    A: pick("A"),
    B: pick("B"),
    C: pick("C"),
    D: pick("D"),
  };
}

/**
 * Accepts BOTH the original project JSON format:
 *   { subject_slug, question_text, options, correct_answer, image_url, topic_id, exam_id, ... }
 * AND the ESSLCE JSON format:
 *   { id, question, options, correctAnswer, explanation, subject, topic, year, month, source, difficulty, type, image }
 */
export function parseAndNormalizeQuestions(payload: unknown): {
  rawQuestions: unknown[];
  questions: NormalizedImportQuestion[];
} {
  const rawList = Array.isArray(payload)
    ? payload
    : isRecord(payload)
      ? payload.questions
      : null;

  if (!Array.isArray(rawList) || rawList.length === 0) {
    throw new Error('Provide between 1 and 500 questions as a JSON array [...] or { "questions": [...] }.');
  }

  // Keep only question entries if a mixed array includes metadata/passage blocks with type !== "question".
  const filteredRaw = rawList.filter((item) => {
    if (!isRecord(item)) return true;
    const itemType = readString(item.type);
    if (!itemType) return true;
    return itemType.toLowerCase() === "question";
  });

  if (filteredRaw.length === 0 || filteredRaw.length > MAX_IMPORT_QUESTIONS) {
    throw new Error(`Provide between 1 and ${MAX_IMPORT_QUESTIONS} questions.`);
  }

  const questions = filteredRaw.map((value, index): NormalizedImportQuestion => {
    if (!isRecord(value)) {
      throw new Error(`Question ${index + 1} must be an object.`);
    }

    const questionText = readString(value.question_text ?? value.question);
    if (!questionText || questionText.length > 10_000) {
      throw new Error(`Question ${index + 1}: question / question_text must be a non-empty string.`);
    }

    const options = normalizeOptions(value.options, index);
    const correctAnswer = normalizeAnswer(value.correct_answer ?? value.correctAnswer, index);
    const difficulty = normalizeDifficulty(value.difficulty, index);

    const explanationRaw = value.explanation;
    let explanation: string | null = null;
    if (explanationRaw !== undefined && explanationRaw !== null && explanationRaw !== "") {
      if (typeof explanationRaw !== "string" || explanationRaw.length > 10_000) {
        throw new Error(`Question ${index + 1}: explanation must be text (up to 10000 characters).`);
      }
      explanation = explanationRaw.trim() || null;
    }

    const imageUrl = normalizeImageUrl(value.image_url ?? value.image, index);

    const examId = readString(value.exam_id ?? value.examId);
    if (examId && !UUID_PATTERN.test(examId)) {
      throw new Error(`Question ${index + 1}: exam_id must be a valid UUID or null.`);
    }

    const topicId = readString(value.topic_id ?? value.topicId);
    if (topicId && !UUID_PATTERN.test(topicId)) {
      throw new Error(`Question ${index + 1}: topic_id must be a valid UUID or null.`);
    }

    const topicName = !topicId ? readString(value.topic) : null;
    if (topicName && topicName.length > 120) {
      throw new Error(`Question ${index + 1}: topic name must be 120 characters or fewer.`);
    }

    const subjectNameRaw = readString(value.subject);
    const subjectSlugRaw = readString(value.subject_slug ?? value.subjectSlug);
    const subjectSlug = subjectSlugRaw
      ? subjectSlugRaw.toLowerCase()
      : subjectNameRaw
        ? slugifyCourseName(subjectNameRaw)
        : null;

    if (subjectSlug && !isValidSlug(subjectSlug)) {
      throw new Error(`Question ${index + 1}: subject / subject_slug "${subjectSlug}" is invalid.`);
    }

    const subjectName = subjectNameRaw ?? (subjectSlug ? titleFromSlug(subjectSlug) : null);
    const inferredStream = subjectSlug ? inferStreamFromSlug(subjectSlug) : null;

    const year =
      typeof value.year === "number" && Number.isInteger(value.year) && value.year >= 1900 && value.year <= 2200
        ? value.year
        : null;
    const month = formatMonth(value.month);

    let source = readString(value.source);
    if (!source && (year || month)) {
      source = ["EUEE", year, month].filter(Boolean).join(" ");
    }
    if (source && source.length > 500) {
      source = source.slice(0, 500);
    }

    const externalId = readString(value.id);
    const rawNumber = value.question_number ?? value.questionNumber;
    let questionNumber: number | null = null;
    if (rawNumber !== undefined && rawNumber !== null) {
      if (typeof rawNumber !== "number" || !Number.isInteger(rawNumber) || rawNumber < 1) {
        throw new Error(`Question ${index + 1}: question_number must be a positive integer or null.`);
      }
      questionNumber = rawNumber;
    } else if (externalId) {
      questionNumber = extractTrailingNumber(externalId);
    }

    return {
      questionText,
      options,
      correctAnswer,
      explanation,
      imageUrl,
      difficulty,
      source,
      questionNumber,
      subjectName,
      subjectSlug,
      inferredStream,
      examId,
      topicId,
      topicName,
      year,
      month,
      externalId,
    };
  });

  return { rawQuestions: filteredRaw, questions };
}

export function titleFromSlug(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}
