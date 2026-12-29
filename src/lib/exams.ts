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

export function monthNumberToName(month: number | null | undefined): string | null {
  if (!month || month < 1 || month > 12) return null;
  return new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2020, month - 1, 1)),
  );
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
