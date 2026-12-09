export interface AnswerRecord {
  selectedAnswer: string;
  isCorrect: boolean;
  answeredAt: string;
  timeSpentMs: number;
}

export interface Session {
  id: string;
  startedAt: string;
  endedAt: string;
  questionIds: string[];
  score: number;
  total: number;
  topicIds: string[];
}

export interface ProgressData {
  version: 1;
  answers: Record<string, AnswerRecord>;
  sessions: Session[];
  bookmarkedQuestions: string[];
  lastTopicFilter: string[];
  /** Per-lecture resets, topic id -> when and which questions. An answer to
   *  one of `ids` made at or before `at` is dropped on every merge, so a reset
   *  sticks across synced devices. */
  resets?: Record<string, { at: string; ids: string[] }>;
  /** When the whole QBank was last reset; older answers and sessions drop. */
  clearedAt?: string;
}

export const DEFAULT_PROGRESS: ProgressData = {
  version: 1,
  answers: {},
  sessions: [],
  bookmarkedQuestions: [],
  lastTopicFilter: [],
};
