export type ExamPaperGroup = {
  key: string;
  filterType: "exam_id" | "source";
  filterValue: string;
  title: string;
  shortLabel: string;
  year: number | null;
  monthLabel: string | null;
  monthOrder: number;
  questionCount: number;
};

export type CourseTopicGroup = {
  id: string;
  name: string;
  slug: string;
  questionCount: number;
};

const MONTH_NAMES = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
  // Ethiopian calendar months commonly seen on EUEE / Exit exams
  "meskerem",
  "tikimt",
  "hidar",
  "tahsas",
  "tir",
  "yikatit",
  "yekatit",
  "megabit",
  "miyazya",
  "ginbot",
  "sene",
  "hamle",
  "nehase",
  "pagume",
];

function extractMonth(text: string): { label: string; order: number } | null {
  const lower = text.toLowerCase();
  for (let i = 0; i < MONTH_NAMES.length; i += 1) {
    const name = MONTH_NAMES[i];
    const match = lower.match(new RegExp(`\\b${name}\\b`));
    if (match) {
      const label = name.charAt(0).toUpperCase() + name.slice(1);
      // Use 1..12 for Gregorian, or approximate ordering for Ethiopian months.
      const order = i < 12 ? i + 1 : ((i - 12) % 12) + 1;
      return { label, order };
    }
  }
  return null;
}

const GREGORIAN_MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

export function monthNumberToName(month: number | null | undefined): string | null {
  if (!month || month < 1 || month > 12) return null;
  return new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2020, month - 1, 1)),
  );
}

/**
 * Converts a Gregorian month name (e.g. "July") or numeric string ("7") to 1..12.
 * Returns null for Ethiopian calendar months so callers can preserve the exact name in `exams.name`.
 */
export function monthNameToNumber(month: string | null | undefined): number | null {
  if (!month) return null;
  const trimmed = month.trim().toLowerCase();
  if (/^\d{1,2}$/.test(trimmed)) {
    const n = Number.parseInt(trimmed, 10);
    return n >= 1 && n <= 12 ? n : null;
  }
  const index = GREGORIAN_MONTHS.indexOf(trimmed);
  if (index >= 0) return index + 1;
  // Also accept 3-letter prefixes like "jul", "jun", "sep"
  const prefixIndex = GREGORIAN_MONTHS.findIndex((m) => trimmed.length >= 3 && m.startsWith(trimmed.slice(0, 3)));
  return prefixIndex >= 0 ? prefixIndex + 1 : null;
}

/**
 * Builds a clean base exam paper name (e.g. "National ESSLCE Exam" or "National EUEE Exam").
 * If the caller passes a custom label, it is preserved cleanly.
 */
export function buildBaseExamName({
  customTitle,
  source,
  monthLabel,
  monthNumber,
  courseName,
}: {
  customTitle?: string | null;
  source?: string | null;
  monthLabel?: string | null;
  monthNumber?: number | null;
  courseName?: string | null;
}): string {
  const custom = customTitle?.trim();
  if (custom) return custom.slice(0, 120);

  const src = source?.trim() ?? "";
  let kind = "National EUEE Exam";
  if (/esslce/i.test(src)) kind = "National ESSLCE Exam";
  else if (/model/i.test(src)) kind = "Model Exam";
  else if (/mock/i.test(src)) kind = "Mock Exam";
  else if (src && !/\b(19\d{2}|20\d{2}|21\d{2})\b/.test(src)) kind = src.slice(0, 90);

  // If the month is Ethiopian (not mapped to Gregorian 1..12), keep it inside the exam name.
  if (monthLabel && !monthNumber) {
    return `(${monthLabel}) ${kind}`.slice(0, 120);
  }
  if (courseName && /model|mock/i.test(kind)) {
    return `${courseName} ${kind}`.slice(0, 120);
  }
  return kind;
}

/**
 * Parses a source label like "ESSLCE 2026 July" or "EUEE 2025" into a clean
 * display title, year, and month so papers sort newest-year-first.
 */
export function parseSourceMetadata(source: string): {
  title: string;
  shortLabel: string;
  year: number | null;
  monthLabel: string | null;
  monthOrder: number;
} {
  const trimmed = source.trim();
  const yearMatch = trimmed.match(/\b(19\d{2}|20\d{2}|21\d{2})\b/);
  const year = yearMatch ? Number.parseInt(yearMatch[1], 10) : null;
  const monthInfo = extractMonth(trimmed);
  const monthLabel = monthInfo?.label ?? null;
  const monthOrder = monthInfo?.order ?? 0;

  if (year) {
    const monthPart = monthLabel ? ` (${monthLabel})` : "";
    const isEsslce = /esslce/i.test(trimmed);
    const examKind = isEsslce ? "ESSLCE Exam" : /model/i.test(trimmed) ? "Model Exam" : "EUEE Exam";
    return {
      title: `${year}${monthPart} National ${examKind}`,
      shortLabel: `Year ${year}${monthPart}`,
      year,
      monthLabel,
      monthOrder,
    };
  }

  return {
    title: trimmed,
    shortLabel: trimmed.length > 26 ? `${trimmed.slice(0, 24)}…` : trimmed,
    year: null,
    monthLabel,
    monthOrder,
  };
}

export function sortExamPapers(papers: ExamPaperGroup[]): ExamPaperGroup[] {
  return [...papers].sort((a, b) => {
    const yearA = a.year ?? -1;
    const yearB = b.year ?? -1;
    if (yearA !== yearB) return yearB - yearA;
    if (a.monthOrder !== b.monthOrder) return b.monthOrder - a.monthOrder;
    return a.title.localeCompare(b.title);
  });
}

export function formatTimerSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${hours}:${pad(minutes)}:${pad(seconds)}`;
}
