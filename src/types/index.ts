export type UUID = string;

export interface User {
  id: UUID;
  telegramId: string;
  displayName: string | null;
  username: string | null;
  createdAt: string;
}

export interface Subject {
  id: UUID;
  name: string;
  slug: string;
  description: string | null;
  createdAt: string;
}

export interface Exam {
  id: UUID;
  name: string;
  year: number | null;
  month: number | null;
  createdAt: string;
}

export type QuestionDifficulty = "easy" | "medium" | "hard";
export type QuestionOption = { id: "A" | "B" | "C" | "D"; text: string };

export interface Question {
  id: UUID;
  subjectId: UUID;
  topicId: UUID | null;
  examId: UUID | null;
  prompt: string;
  options: [QuestionOption, QuestionOption, QuestionOption, QuestionOption];
  correctOption: QuestionOption["id"];
  explanation: string | null;
  difficulty: QuestionDifficulty;
  imagePath: string | null;
  source: string | null;
  createdAt: string;
}

export interface Attempt {
  id: UUID;
  userId: UUID;
  examId: UUID | null;
  mode: "practice" | "mock";
  startedAt: string;
  completedAt: string | null;
  score: number | null;
}

export interface AttemptAnswer {
  id: UUID;
  attemptId: UUID;
  questionId: UUID;
  selectedOption: QuestionOption["id"] | null;
  isCorrect: boolean | null;
  answeredAt: string | null;
}

export interface Bookmark {
  id: UUID;
  userId: UUID;
  questionId: UUID;
  createdAt: string;
}
