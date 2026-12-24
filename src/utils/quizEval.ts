import type {
  PerformanceRecord,
  Quiz,
  QuizAnswerRecord,
  QuizAttempt,
  TopicPerformanceSlice,
} from '../types/study';

export function evaluateQuizAttempt(params: {
  attemptId: string;
  userId: string;
  quiz: Quiz;
  selectedAnswers: Record<string, number | null>;
  markedForReviewIds?: string[];
  timeTakenSeconds: number;
  completedAt?: string;
}): QuizAttempt {
  const {
    attemptId,
    userId,
    quiz,
    selectedAnswers,
    markedForReviewIds = [],
    timeTakenSeconds,
    completedAt = new Date().toISOString(),
  } = params;

  let correctCount = 0;
  let incorrectCount = 0;
  let unansweredCount = 0;
  let marksScored = 0;
  let totalMarks = 0;

  const negativeMarkingEnabled = Boolean(quiz.negativeMarkingEnabled);
  const negativePenalty =
    negativeMarkingEnabled &&
    typeof quiz.negativeMarkPerWrong === 'number' &&
    quiz.negativeMarkPerWrong > 0
      ? quiz.negativeMarkPerWrong
      : 0;

  const answers: QuizAnswerRecord[] = quiz.questions.map((q) => {
    const qMarks = typeof q.marks === 'number' && q.marks > 0 ? q.marks : 1;
    totalMarks += qMarks;

    const selected =
      selectedAnswers[q.id] === undefined ? null : selectedAnswers[q.id];
    const isAnswered = selected !== null && selected >= 0 && selected < q.options.length;
    const isCorrect = isAnswered && selected === q.correctIndex;

    if (!isAnswered) {
      unansweredCount += 1;
    } else if (isCorrect) {
      correctCount += 1;
      marksScored += qMarks;
    } else {
      incorrectCount += 1;
      marksScored -= negativePenalty;
    }

    return {
      questionId: q.id,
      questionText: q.questionText,
      options: [...q.options],
      selectedIndex: isAnswered ? selected : null,
      correctIndex: q.correctIndex,
      isCorrect,
      explanation: q.explanation,
      difficulty: q.difficulty,
      ...(q.relatedTopic ? { relatedTopic: q.relatedTopic } : {}),
      ...(q.examName ? { examName: q.examName } : {}),
      ...(q.examYear !== undefined ? { examYear: q.examYear } : {}),
      ...(q.isAuthenticPyq !== undefined ? { isAuthenticPyq: q.isAuthenticPyq } : {}),
      ...(q.originLabel ? { originLabel: q.originLabel } : {}),
      ...(q.sourceLabel ? { sourceLabel: q.sourceLabel } : {}),
      ...(q.topicName ? { topicName: q.topicName } : {}),
      marks: qMarks,
    };
  });

  const roundedMarksScored = Math.round(marksScored * 100) / 100;
  const totalQuestions = quiz.questions.length;
  const scorePercent =
    totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  return {
    id: attemptId,
    userId,
    quizId: quiz.id,
    quizTitle: quiz.title,
    ...(quiz.quizMode ? { quizMode: quiz.quizMode } : {}),
    ...(quiz.materialTitle ? { materialTitle: quiz.materialTitle } : {}),
    ...(quiz.examName ? { examName: quiz.examName } : {}),
    ...(quiz.subjectId ? { subjectId: quiz.subjectId } : {}),
    ...(quiz.subjectName ? { subjectName: quiz.subjectName } : {}),
    ...(quiz.topicName ? { topicName: quiz.topicName } : {}),
    difficulty: quiz.difficulty,
    totalQuestions,
    correctCount,
    incorrectCount,
    unansweredCount,
    marksScored: roundedMarksScored,
    totalMarks,
    ...(quiz.negativeMarkingEnabled !== undefined
      ? { negativeMarkingEnabled: quiz.negativeMarkingEnabled }
      : {}),
    ...(negativePenalty > 0 ? { negativeMarkPerWrong: negativePenalty } : {}),
    scorePercent,
    timeTakenSeconds: Math.max(0, Math.round(timeTakenSeconds)),
    ...(markedForReviewIds.length > 0 ? { markedForReviewIds } : {}),
    answers,
    completedAt,
  };
}

export function buildPerformanceRecordFromAttempt(
  attempt: QuizAttempt,
): PerformanceRecord {
  const topicTotals = new Map<string, { total: number; correct: number }>();

  for (const ans of attempt.answers) {
    const topic = (ans.topicName || ans.relatedTopic || attempt.topicName || 'General').trim();
    const cur = topicTotals.get(topic) || { total: 0, correct: 0 };
    cur.total += 1;
    if (ans.isCorrect) cur.correct += 1;
    topicTotals.set(topic, cur);
  }

  const topicBreakdown: TopicPerformanceSlice[] = Array.from(topicTotals.entries()).map(
    ([topicName, stats]) => ({
      topicName,
      total: stats.total,
      correct: stats.correct,
      accuracyPercent: stats.total > 0 ? Math.round((stats.correct / stats.total) * 100) : 0,
    }),
  );

  const weakTopics = topicBreakdown
    .filter((t) => t.accuracyPercent < 70)
    .map((t) => t.topicName);

  return {
    id: `perf_${attempt.id}`,
    userId: attempt.userId,
    attemptId: attempt.id,
    quizMode: attempt.quizMode || 'material',
    examName: attempt.examName || attempt.materialTitle || 'Study Material',
    subjectName: attempt.subjectName || 'General',
    accuracyPercent: attempt.scorePercent,
    marksScored: attempt.marksScored ?? attempt.correctCount,
    totalMarks: attempt.totalMarks ?? attempt.totalQuestions,
    timeTakenSeconds: attempt.timeTakenSeconds,
    weakTopics,
    topicBreakdown,
    recordedAt: attempt.completedAt,
  };
}

export function getPerformanceVerdict(scorePercent: number): string {
  if (scorePercent >= 85) return 'Excellent';
  if (scorePercent >= 70) return 'Strong';
  if (scorePercent >= 50) return 'Developing';
  return 'Needs Practice';
}

export function formatDurationSeconds(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
