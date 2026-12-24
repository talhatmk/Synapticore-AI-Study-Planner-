import type {
  DifficultyLevel,
  PerformanceRecord,
  PyqQuestion,
  Quiz,
  QuizAttempt,
  QuizDifficulty,
  QuizQuestion,
} from '../types/study';

export interface PyqSelectionCriteria {
  examName: string;
  subjectName: string;
  topicName: string; // 'ALL' or specific chapter
  years: number[]; // empty array = all available years
  difficulty: QuizDifficulty;
  questionCount: number;
}

export interface PyqSelectionResult {
  matchedQuestions: QuizQuestion[];
  authenticCount: number;
  deficit: number;
}

/**
 * Formats the display origin label for any question.
 * Authentic PYQs with a verified examYear render as "(KCET 2022)".
 * Uploaded PYQs without an explicit year render as "(KCET · Uploaded PYQ)" without inventing a year.
 * Non-PYQ AI practice fallback questions strictly render as "AI-Generated Practice Question".
 */
export function formatQuestionOriginLabel(q: {
  isAuthenticPyq?: boolean;
  examName?: string;
  examYear?: number | null;
}): string {
  if (q.isAuthenticPyq === false) {
    return 'AI-Generated Practice Question';
  }
  const exam = (q.examName || '').trim();
  if (typeof q.examYear === 'number' && Number.isFinite(q.examYear) && exam) {
    return `(${exam} ${q.examYear})`;
  }
  if (exam) {
    return `(${exam} · Uploaded PYQ)`;
  }
  return 'AI-Generated Practice Question';
}

function norm(s: string | undefined): string {
  return (s || '').trim().toLowerCase();
}

export function selectPyqQuestions(
  userPyqs: PyqQuestion[],
  curatedPyqs: Array<Omit<PyqQuestion, 'userId' | 'createdAt'>>,
  criteria: PyqSelectionCriteria,
): PyqSelectionResult {
  const targetExam = norm(criteria.examName);
  const targetSubject = norm(criteria.subjectName);
  const targetTopic = norm(criteria.topicName);
  const filterByTopic = targetTopic !== '' && targetTopic !== 'all';
  const yearSet = new Set(criteria.years.filter((y) => Number.isFinite(y)));
  const filterByYear = yearSet.size > 0;
  const filterByDifficulty = criteria.difficulty !== 'mixed';

  // Prioritize student-uploaded authentic PYQs first, then verified archive PYQs
  const userIds = new Set(userPyqs.map((u) => u.id));
  const combined = [...userPyqs, ...curatedPyqs];
  const seenText = new Set<string>();
  const filtered: typeof combined = [];

  for (const item of combined) {
    if (!item.isAuthenticPyq) continue;
    if (norm(item.examName) !== targetExam) continue;
    if (norm(item.subjectName) !== targetSubject) continue;
    if (filterByTopic && norm(item.topicName) !== targetTopic) continue;
    if (filterByYear && (typeof item.examYear !== 'number' || !yearSet.has(item.examYear))) {
      continue;
    }
    if (filterByDifficulty && item.difficulty !== criteria.difficulty) {
      continue;
    }
    const textKey = norm(item.questionText);
    if (seenText.has(textKey)) continue;
    seenText.add(textKey);
    filtered.push(item);
  }

  // Sort newest year first, prioritizing user-uploaded PYQs within the same year
  filtered.sort((a, b) => {
    const ya = typeof a.examYear === 'number' ? a.examYear : 0;
    const yb = typeof b.examYear === 'number' ? b.examYear : 0;
    if (yb !== ya) return yb - ya;
    const aUser = userIds.has(a.id) ? 0 : 1;
    const bUser = userIds.has(b.id) ? 0 : 1;
    if (aUser !== bUser) return aUser - bUser;
    return a.id.localeCompare(b.id);
  });

  const selected = filtered.slice(0, criteria.questionCount);
  const matchedQuestions: QuizQuestion[] = selected.map((q) => ({
    id: q.id,
    questionText: q.questionText,
    options: [...q.options] as [string, string, string, string],
    correctIndex: q.correctIndex,
    explanation: q.explanation,
    difficulty: q.difficulty,
    relatedTopic: q.topicName,
    topicName: q.topicName,
    examName: q.examName,
    examYear: q.examYear ?? null,
    isAuthenticPyq: true,
    originLabel: formatQuestionOriginLabel({
      isAuthenticPyq: true,
      examName: q.examName,
      examYear: q.examYear ?? null,
    }),
    sourceLabel: q.sourceLabel,
    marks: q.marks || 1,
  }));

  const deficit = Math.max(0, criteria.questionCount - matchedQuestions.length);
  return {
    matchedQuestions,
    authenticCount: matchedQuestions.length,
    deficit,
  };
}

export function buildRetryIncorrectQuiz(
  attempt: QuizAttempt,
  userId: string,
): Quiz | null {
  const missed = attempt.answers.filter((a) => !a.isCorrect);
  if (missed.length === 0) return null;

  const questions: QuizQuestion[] = missed.map((a, idx) => ({
    id: `${a.questionId}_retry_${idx}`,
    questionText: a.questionText,
    options: [
      a.options[0] || '',
      a.options[1] || '',
      a.options[2] || '',
      a.options[3] || '',
    ],
    correctIndex: a.correctIndex,
    explanation: a.explanation,
    difficulty: a.difficulty as DifficultyLevel,
    ...(a.relatedTopic ? { relatedTopic: a.relatedTopic } : {}),
    ...(a.topicName ? { topicName: a.topicName } : {}),
    ...(a.examName ? { examName: a.examName } : {}),
    ...(a.examYear !== undefined ? { examYear: a.examYear } : {}),
    ...(a.isAuthenticPyq !== undefined ? { isAuthenticPyq: a.isAuthenticPyq } : {}),
    ...(a.originLabel ? { originLabel: a.originLabel } : {}),
    ...(a.sourceLabel ? { sourceLabel: a.sourceLabel } : {}),
    marks: a.marks ?? 1,
  }));

  return {
    id: `quiz_retry_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    userId,
    quizMode: 'retry_incorrect',
    ...(attempt.examName ? { examName: attempt.examName } : {}),
    ...(attempt.subjectId ? { subjectId: attempt.subjectId } : {}),
    ...(attempt.subjectName ? { subjectName: attempt.subjectName } : {}),
    ...(attempt.topicName ? { topicName: attempt.topicName } : {}),
    title: `Retry Missed Questions — ${attempt.quizTitle}`,
    difficulty: attempt.difficulty,
    questionCount: questions.length,
    timeLimitMinutes: Math.max(5, Math.ceil(questions.length * 1.5)),
    ...(attempt.negativeMarkingEnabled !== undefined
      ? { negativeMarkingEnabled: attempt.negativeMarkingEnabled }
      : {}),
    ...(typeof attempt.negativeMarkPerWrong === 'number'
      ? { negativeMarkPerWrong: attempt.negativeMarkPerWrong }
      : {}),
    questions,
    createdAt: new Date().toISOString(),
  };
}

export interface ChapterPerformanceSummary {
  topicName: string;
  subjectName: string;
  examName: string;
  attempted: number;
  correct: number;
  accuracyPercent: number;
  isWeak: boolean;
}

export interface PyqPerformanceSummary {
  totalAttempts: number;
  averageAccuracy: number | null;
  latestVsPreviousDelta: number | null;
  weakChapters: ChapterPerformanceSummary[];
  subjectBreakdown: Array<{
    subjectName: string;
    attempts: number;
    accuracyPercent: number;
  }>;
}

export function computePyqPerformanceSummary(
  attempts: QuizAttempt[],
  _records: PerformanceRecord[] = [],
): PyqPerformanceSummary {
  const sorted = [...attempts].sort((a, b) => a.completedAt.localeCompare(b.completedAt));
  if (sorted.length === 0) {
    return {
      totalAttempts: 0,
      averageAccuracy: null,
      latestVsPreviousDelta: null,
      weakChapters: [],
      subjectBreakdown: [],
    };
  }

  const avg = Math.round(
    sorted.reduce((sum, a) => sum + a.scorePercent, 0) / sorted.length,
  );
  const delta =
    sorted.length >= 2
      ? sorted[sorted.length - 1].scorePercent - sorted[sorted.length - 2].scorePercent
      : null;

  const chapterMap = new Map<
    string,
    { topicName: string; subjectName: string; examName: string; attempted: number; correct: number }
  >();
  const subjectMap = new Map<string, { attempts: number; totalScore: number }>();

  for (const att of sorted) {
    const subj = att.subjectName || 'General';
    const prevSubj = subjectMap.get(subj) || { attempts: 0, totalScore: 0 };
    subjectMap.set(subj, {
      attempts: prevSubj.attempts + 1,
      totalScore: prevSubj.totalScore + att.scorePercent,
    });

    for (const ans of att.answers) {
      const topic = (ans.topicName || ans.relatedTopic || att.topicName || 'General').trim();
      const exam = (ans.examName || att.examName || 'Practice').trim();
      const key = `${exam}::${subj}::${topic.toLowerCase()}`;
      const existing = chapterMap.get(key) || {
        topicName: topic,
        subjectName: subj,
        examName: exam,
        attempted: 0,
        correct: 0,
      };
      existing.attempted += 1;
      if (ans.isCorrect) existing.correct += 1;
      chapterMap.set(key, existing);
    }
  }

  const weakChapters: ChapterPerformanceSummary[] = Array.from(chapterMap.values())
    .map((c) => {
      const acc = c.attempted > 0 ? Math.round((c.correct / c.attempted) * 100) : 0;
      return {
        ...c,
        accuracyPercent: acc,
        isWeak: acc < 70,
      };
    })
    .sort((a, b) => a.accuracyPercent - b.accuracyPercent || b.attempted - a.attempted);

  const subjectBreakdown = Array.from(subjectMap.entries()).map(([subjectName, s]) => ({
    subjectName,
    attempts: s.attempts,
    accuracyPercent: Math.round(s.totalScore / s.attempts),
  }));

  return {
    totalAttempts: sorted.length,
    averageAccuracy: avg,
    latestVsPreviousDelta: delta,
    weakChapters,
    subjectBreakdown,
  };
}
