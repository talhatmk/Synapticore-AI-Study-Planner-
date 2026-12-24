export type ThemeMode = 'light' | 'dark';
export type DifficultyLevel = 'easy' | 'medium' | 'hard';
export type QuizDifficulty = 'easy' | 'medium' | 'hard' | 'mixed';
export type PriorityLevel = 'low' | 'medium' | 'high';
export type KnowledgeLevel = 'beginner' | 'intermediate' | 'advanced';
export type PreferredStudyTime = 'morning' | 'afternoon' | 'evening' | 'night';
export type QuizMode = 'material' | 'pyq' | 'retry_incorrect';

export type NavSection =
  | 'dashboard'
  | 'planner'
  | 'exams'
  | 'subjects'
  | 'materials'
  | 'doubts'
  | 'pyq'
  | 'quiz'
  | 'flashcards'
  | 'history'
  | 'analytics'
  | 'notifications'
  | 'profile'
  | 'settings';

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  preferredTheme: ThemeMode;
  dailyStudyHours: number;
  preferredStudyTime: PreferredStudyTime;
  notificationsEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Exam {
  id: string;
  userId: string;
  title: string;
  examDate: string; // YYYY-MM-DD
  targetScore?: number;
  status: 'upcoming' | 'completed';
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Subject {
  id: string;
  userId: string;
  examId?: string;
  name: string;
  color?: string;
  difficulty: DifficultyLevel;
  priority: PriorityLevel;
  knowledgeLevel: KnowledgeLevel;
  createdAt: string;
  updatedAt: string;
}

export interface Topic {
  id: string;
  userId: string;
  subjectId: string;
  title: string;
  difficulty: DifficultyLevel;
  priority: PriorityLevel;
  estimatedMinutes: number;
  completed: boolean;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StudyTask {
  id: string;
  userId: string;
  examId?: string;
  subjectId?: string;
  subjectName?: string;
  topicId?: string;
  title: string;
  scheduledDate: string; // YYYY-MM-DD
  startTime?: string; // HH:mm
  durationMinutes: number;
  priority: PriorityLevel;
  status: 'pending' | 'completed';
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StudyMaterial {
  id: string;
  userId: string;
  subjectId?: string;
  subjectName?: string;
  title: string;
  description?: string;
  fileName: string;
  fileSizeBytes: number;
  pageCount?: number;
  extractedTextPreview?: string;
  serverFileId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PyqSource {
  id: string;
  userId: string;
  title: string;
  examName: string;
  subjectName: string;
  examYear?: number;
  sourceType: 'official_archive' | 'uploaded_pdf';
  fileName?: string;
  serverFileId?: string;
  questionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PyqQuestion {
  id: string;
  userId: string;
  sourceId?: string;
  examName: string;
  subjectName: string;
  topicName: string;
  examYear?: number | null;
  questionText: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  difficulty: DifficultyLevel;
  marks: number;
  isAuthenticPyq: boolean;
  sourceLabel: string;
  createdAt: string;
}

export interface QuizQuestion {
  id: string;
  questionText: string;
  options: [string, string, string, string];
  correctIndex: number; // 0..3
  explanation: string;
  difficulty: DifficultyLevel;
  relatedTopic?: string;
  // PYQ provenance fields (optional for backwards compatibility with material quizzes)
  examName?: string;
  examYear?: number | null;
  isAuthenticPyq?: boolean;
  originLabel?: string; // e.g. "(KCET 2022)" or "AI-Generated Practice Question"
  sourceLabel?: string;
  topicName?: string;
  marks?: number;
}

export interface Quiz {
  id: string;
  userId: string;
  quizMode?: QuizMode;
  materialId?: string;
  materialTitle?: string;
  examName?: string;
  subjectId?: string;
  subjectName?: string;
  topicName?: string;
  selectedYears?: number[];
  authenticCount?: number;
  aiPracticeCount?: number;
  title: string;
  difficulty: QuizDifficulty;
  questionCount: number;
  timeLimitMinutes?: number;
  negativeMarkingEnabled?: boolean;
  negativeMarkPerWrong?: number;
  questions: QuizQuestion[];
  createdAt: string;
}

export interface QuizAnswerRecord {
  questionId: string;
  questionText: string;
  options: string[];
  selectedIndex: number | null;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string;
  difficulty: DifficultyLevel;
  relatedTopic?: string;
  examName?: string;
  examYear?: number | null;
  isAuthenticPyq?: boolean;
  originLabel?: string;
  sourceLabel?: string;
  topicName?: string;
  marks?: number;
}

export interface QuizAttempt {
  id: string;
  userId: string;
  quizId: string;
  quizTitle: string;
  quizMode?: QuizMode;
  materialTitle?: string;
  examName?: string;
  subjectId?: string;
  subjectName?: string;
  topicName?: string;
  difficulty: QuizDifficulty;
  totalQuestions: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  marksScored?: number;
  totalMarks?: number;
  negativeMarkingEnabled?: boolean;
  negativeMarkPerWrong?: number;
  scorePercent: number;
  timeTakenSeconds: number;
  markedForReviewIds?: string[];
  answers: QuizAnswerRecord[];
  completedAt: string;
}

export interface TopicPerformanceSlice {
  topicName: string;
  total: number;
  correct: number;
  accuracyPercent: number;
}

export interface PerformanceRecord {
  id: string;
  userId: string;
  attemptId: string;
  quizMode: QuizMode;
  examName: string;
  subjectName: string;
  accuracyPercent: number;
  marksScored: number;
  totalMarks: number;
  timeTakenSeconds: number;
  weakTopics: string[];
  topicBreakdown: TopicPerformanceSlice[];
  recordedAt: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'exam' | 'task' | 'quiz' | 'system';
  relatedId?: string;
  isRead: boolean;
  createdAt: string;
}

export interface DoubtMessage {
  id: string;
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  subjectName?: string;
  examName?: string;
  contextLabel?: string;
  hasAttachment?: boolean;
  createdAt: string;
}

export interface DoubtSeedContext {
  prompt?: string;
  subjectName?: string;
  examName?: string;
  contextLabel?: string;
  materialId?: string;
}

export type FlashcardFocusMode = 'mixed' | 'key_concepts' | 'definitions' | 'exam_traps';

export interface FlashcardItem {
  id: string;
  front: string;
  back: string;
  hint?: string;
  topicTag: string;
  difficulty: DifficultyLevel;
}

export interface FlashcardDeck {
  id: string;
  userId: string;
  materialId?: string;
  materialTitle: string;
  subjectId?: string;
  subjectName?: string;
  title: string;
  focusMode?: FlashcardFocusMode;
  cardCount: number;
  cards: FlashcardItem[];
  masteredCardIds: string[];
  reviewCardIds: string[];
  lastStudiedAt?: string;
  createdAt: string;
  updatedAt: string;
}


