import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDaysRemaining,
  generateStudySchedule,
  validateRegistrationInput,
} from './planner';
import {
  computeDailyStudyGoalSummary,
  computeDashboardStats,
  computeDataGroundedInsights,
  computeStudyMilestones,
  computeSubjectPerformance,
  computeWeeklyActivity,
  formatMinutesCompact,
  formatShortChartLabel,
} from './analytics';
import {
  evaluateQuizAttempt,
  formatDurationSeconds,
  buildPerformanceRecordFromAttempt,
} from './quizEval';
import {
  buildRetryIncorrectQuiz,
  computePyqPerformanceSummary,
  formatQuestionOriginLabel,
  selectPyqQuestions,
} from './pyq';
import { dedupeQuestionsByText, splitIntoBatchSizes } from './quizBatch';
import {
  buildAcademicReportSnapshot,
  createAcademicSummaryPdfDocument,
} from './pdfReport';
import {
  applyCardRecallDecision,
  buildStudyQueue,
  computeDeckMasteryStats,
} from './flashcards';
import {
  buildOfflineMaterialEntry,
  buildOfflineQuizEntry,
  mergeOfflineCachedItems,
} from './offlineDb';
import {
  appendDictatedTranscript,
  extractSpeechTranscriptSegments,
  formatSpeechErrorMessage,
} from './speech';
import {
  clampPomodoroSettings,
  computeProgressRatio,
  formatCountdown,
  getNextPhaseAfterCompletion,
  getPhaseDurationSeconds,
} from './pomodoro';
import { CURATED_PYQ_BANK } from '../data/pyqBank';
import type {
  Exam,
  FlashcardDeck,
  PyqQuestion,
  Quiz,
  QuizAttempt,
  StudyMaterial,
  StudyTask,
  Subject,
  Topic,
} from '../types/study';

test('calculateDaysRemaining returns accurate day difference', () => {
  assert.equal(calculateDaysRemaining('2026-11-27', '2026-11-17'), 10);
  assert.equal(calculateDaysRemaining('2026-11-17', '2026-11-17'), 0);
});

test('generateStudySchedule respects daily study hours limit', () => {
  const exam: Exam = {
    id: 'ex1',
    userId: 'u1',
    title: 'GATE CS 2027',
    examDate: '2026-11-27',
    status: 'upcoming',
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
  };
  const subjects: Subject[] = [
    {
      id: 's1',
      userId: 'u1',
      examId: 'ex1',
      name: 'Operating Systems',
      difficulty: 'hard',
      priority: 'high',
      knowledgeLevel: 'beginner',
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    },
  ];
  const topics: Topic[] = [
    {
      id: 't1',
      userId: 'u1',
      subjectId: 's1',
      title: 'CPU Scheduling & Deadlocks',
      difficulty: 'hard',
      priority: 'high',
      estimatedMinutes: 90,
      completed: false,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    },
    {
      id: 't2',
      userId: 'u1',
      subjectId: 's1',
      title: 'Virtual Memory & Paging',
      difficulty: 'medium',
      priority: 'high',
      estimatedMinutes: 90,
      completed: false,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    },
  ];

  const tasks = generateStudySchedule({
    userId: 'u1',
    exam,
    subjects,
    topics,
    existingTasks: [],
    dailyStudyHours: 2, // 120 mins/day max
    preferredStudyTime: 'morning',
    startDateIso: '2026-11-17',
  });

  assert.ok(tasks.length >= 2);
  const byDate = new Map<string, number>();
  for (const t of tasks) {
    byDate.set(t.scheduledDate, (byDate.get(t.scheduledDate) ?? 0) + t.durationMinutes);
  }
  for (const mins of byDate.values()) {
    assert.ok(mins <= 120, `Exceeded daily cap of 120m: got ${mins}m`);
  }
});

test('evaluateQuizAttempt tallies correct, incorrect, unanswered and percentage', () => {
  const quiz: Quiz = {
    id: 'q1',
    userId: 'u1',
    title: 'OS Quiz',
    difficulty: 'mixed',
    questionCount: 3,
    questions: [
      {
        id: 'qq1',
        questionText: 'Which scheduling algorithm can cause starvation?',
        options: ['FCFS', 'Round Robin', 'SJF', 'FIFO'],
        correctIndex: 2,
        explanation: 'SJF can starve long jobs.',
        difficulty: 'easy',
      },
      {
        id: 'qq2',
        questionText: 'What prevents circular wait?',
        options: ['Resource ordering', 'Paging', 'Thrashing', 'Spooling'],
        correctIndex: 0,
        explanation: 'Imposing a total ordering on resources prevents circular wait.',
        difficulty: 'medium',
      },
      {
        id: 'qq3',
        questionText: 'Page fault happens when?',
        options: ['Page not in RAM', 'CPU idle', 'Disk full', 'Cache hit'],
        correctIndex: 0,
        explanation: 'Page fault occurs on access to an unmapped page.',
        difficulty: 'easy',
      },
    ],
    createdAt: '2026-11-17T00:00:00Z',
  };

  const attempt = evaluateQuizAttempt({
    attemptId: 'att1',
    userId: 'u1',
    quiz,
    selectedAnswers: { qq1: 2, qq2: 1, qq3: null },
    timeTakenSeconds: 75,
  });

  assert.equal(attempt.correctCount, 1);
  assert.equal(attempt.incorrectCount, 1);
  assert.equal(attempt.unansweredCount, 1);
  assert.equal(attempt.scorePercent, 33);
  assert.equal(attempt.marksScored, 1);
  assert.equal(attempt.totalMarks, 3);
  assert.equal(formatDurationSeconds(75), '01:15');
});

test('analytics computes stats and only emits data-supported insights', () => {
  const exams: Exam[] = [
    {
      id: 'ex1',
      userId: 'u1',
      title: 'Midterm',
      examDate: '2026-11-25',
      status: 'upcoming',
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    },
  ];
  const subjects: Subject[] = [
    {
      id: 's1',
      userId: 'u1',
      name: 'Computer Networks',
      difficulty: 'medium',
      priority: 'medium',
      knowledgeLevel: 'intermediate',
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    },
    {
      id: 's2',
      userId: 'u1',
      name: 'Operating Systems',
      difficulty: 'hard',
      priority: 'high',
      knowledgeLevel: 'beginner',
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    },
  ];
  const topics: Topic[] = [];
  const tasks: StudyTask[] = [
    {
      id: 'tk1',
      userId: 'u1',
      subjectId: 's1',
      title: 'TCP Congestion',
      scheduledDate: '2026-11-17',
      durationMinutes: 60,
      priority: 'medium',
      status: 'completed',
      createdAt: '2026-11-17T00:00:00Z',
      updatedAt: '2026-11-17T00:00:00Z',
    },
  ];
  const attempts: QuizAttempt[] = [
    {
      id: 'a1',
      userId: 'u1',
      quizId: 'q1',
      quizTitle: 'CN Quiz',
      subjectId: 's1',
      subjectName: 'Computer Networks',
      difficulty: 'medium',
      totalQuestions: 5,
      correctCount: 4,
      incorrectCount: 1,
      unansweredCount: 0,
      scorePercent: 80,
      timeTakenSeconds: 120,
      answers: [],
      completedAt: '2026-11-17T00:00:00Z',
    },
    {
      id: 'a2',
      userId: 'u1',
      quizId: 'q2',
      quizTitle: 'OS Quiz',
      subjectId: 's2',
      subjectName: 'Operating Systems',
      difficulty: 'hard',
      totalQuestions: 5,
      correctCount: 2,
      incorrectCount: 3,
      unansweredCount: 0,
      scorePercent: 40,
      timeTakenSeconds: 180,
      answers: [],
      completedAt: '2026-11-17T00:00:00Z',
    },
  ];

  const stats = computeDashboardStats(exams, subjects, tasks, topics, attempts, '2026-11-17');
  assert.equal(stats.averageQuizScore, 60);
  assert.equal(stats.completedTasks, 1);

  const weekly = computeWeeklyActivity(tasks, '2026-11-17', 7);
  assert.equal(weekly.length, 7);
  assert.equal(weekly[6].completedMinutes, 60);

  const subjPerf = computeSubjectPerformance(subjects, topics, tasks, attempts);
  const insights = computeDataGroundedInsights(subjPerf, tasks, attempts);
  assert.ok(insights.some((i) => i.title.includes('Computer Networks') && i.kind === 'strength'));
  assert.ok(insights.some((i) => i.title.includes('Operating Systems') && i.kind === 'focus'));

  // Empty data produces 0 insights
  assert.equal(computeDataGroundedInsights([], [], []).length, 0);
});

test('validateRegistrationInput catches mismatched passwords', () => {
  const err = validateRegistrationInput({
    fullName: 'Ada Lovelace',
    email: 'ada@example.com',
    password: 'password123',
    confirmPassword: 'password456',
  });
  assert.equal(err, 'Passwords do not match.');
  assert.equal(
    validateRegistrationInput({
      fullName: 'Ada Lovelace',
      email: 'ada@example.com',
      password: 'password123',
      confirmPassword: 'password123',
    }),
    null,
  );
});

test('formatShortChartLabel keeps every long subject axis label compact and legible', () => {
  assert.equal(formatShortChartLabel('OS', 13), 'OS');
  assert.equal(formatShortChartLabel('Database Management Systems', 13), 'DMS');
  assert.equal(formatShortChartLabel('Design & Analysis of Algorithms', 13), 'DAA');
  assert.equal(formatShortChartLabel('Operating Systems', 13), 'OS');
});

test('PYQ origin formatting strictly distinguishes authentic PYQs from AI practice questions', () => {
  assert.equal(
    formatQuestionOriginLabel({ isAuthenticPyq: true, examName: 'KCET', examYear: 2022 }),
    '(KCET 2022)',
  );
  assert.equal(
    formatQuestionOriginLabel({ isAuthenticPyq: true, examName: 'JEE Main', examYear: null }),
    '(JEE Main · Uploaded PYQ)',
  );
  assert.equal(
    formatQuestionOriginLabel({ isAuthenticPyq: false, examName: 'KCET', examYear: 2022 }),
    'AI-Generated Practice Question',
  );
});

test('selectPyqQuestions filters by exam, subject, topic, years and prioritizes user uploads', () => {
  const userUploaded: PyqQuestion[] = [
    {
      id: 'user_kcet_2022_calc',
      userId: 'u1',
      examName: 'KCET',
      subjectName: 'Mathematics',
      topicName: 'Calculus',
      examYear: 2022,
      questionText: 'User uploaded KCET 2022 derivative problem: d/dx(sin 2x)',
      options: ['2 cos 2x', 'cos 2x', '-2 cos 2x', '2 sin 2x'],
      correctIndex: 0,
      explanation: 'Chain rule gives 2 cos 2x.',
      difficulty: 'easy',
      marks: 1,
      isAuthenticPyq: true,
      sourceLabel: 'Uploaded PYQ PDF: KCET_2022_Math.pdf',
      createdAt: '2026-11-17T00:00:00Z',
    },
  ];

  const res = selectPyqQuestions(userUploaded, CURATED_PYQ_BANK, {
    examName: 'KCET',
    subjectName: 'Mathematics',
    topicName: 'Calculus',
    years: [2022, 2021],
    difficulty: 'mixed',
    questionCount: 10,
  });

  assert.ok(res.authenticCount >= 5);
  assert.equal(res.matchedQuestions[0].id, 'user_kcet_2022_calc');
  assert.ok(res.matchedQuestions.every((q) => q.examYear === 2022 || q.examYear === 2021));
  assert.ok(res.matchedQuestions.every((q) => q.isAuthenticPyq === true));
  assert.equal(res.deficit, 10 - res.authenticCount);
});

test('buildRetryIncorrectQuiz and computePyqPerformanceSummary identify missed questions and weak chapters', () => {
  const quiz: Quiz = {
    id: 'quiz_pyq_1',
    userId: 'u1',
    quizMode: 'pyq',
    examName: 'KCET',
    subjectName: 'Mathematics',
    topicName: 'Calculus',
    title: 'KCET Mathematics — Calculus PYQ',
    difficulty: 'mixed',
    questionCount: 2,
    questions: [
      {
        id: 'pq1',
        questionText: 'Derivative of x^2 + 3x + 5',
        options: ['2x + 3', '2x + 5', 'x + 3', '2x + 8'],
        correctIndex: 0,
        explanation: 'Power rule gives 2x + 3.',
        difficulty: 'easy',
        examName: 'KCET',
        examYear: 2022,
        isAuthenticPyq: true,
        originLabel: '(KCET 2022)',
        sourceLabel: 'KEA KCET Official Question Paper 2022',
        topicName: 'Calculus',
        marks: 1,
      },
      {
        id: 'pq2',
        questionText: 'Det(2A) for 3x3 matrix with det(A)=5',
        options: ['10', '25', '40', '15'],
        correctIndex: 2,
        explanation: '2^3 * 5 = 40.',
        difficulty: 'medium',
        examName: 'KCET',
        examYear: 2023,
        isAuthenticPyq: true,
        originLabel: '(KCET 2023)',
        sourceLabel: 'KEA KCET Official Question Paper 2023',
        topicName: 'Matrices & Determinants',
        marks: 1,
      },
    ],
    createdAt: '2026-11-17T00:00:00Z',
  };

  const attempt = evaluateQuizAttempt({
    attemptId: 'att_pyq_1',
    userId: 'u1',
    quiz,
    selectedAnswers: { pq1: 0, pq2: 1 },
    markedForReviewIds: ['pq2'],
    timeTakenSeconds: 90,
  });

  assert.equal(attempt.marksScored, 1);
  assert.equal(attempt.totalMarks, 2);
  assert.equal(attempt.scorePercent, 50);
  assert.deepEqual(attempt.markedForReviewIds, ['pq2']);

  const perfRecord = buildPerformanceRecordFromAttempt(attempt);
  assert.ok(perfRecord.weakTopics.includes('Matrices & Determinants'));
  assert.ok(!perfRecord.weakTopics.includes('Calculus'));

  const retryQuiz = buildRetryIncorrectQuiz(attempt, 'u1');
  assert.ok(retryQuiz !== null);
  assert.equal(retryQuiz.questionCount, 1);
  assert.equal(retryQuiz.questions[0].originLabel, '(KCET 2023)');

  const summary = computePyqPerformanceSummary([attempt], [perfRecord]);
  assert.equal(summary.totalAttempts, 1);
  assert.equal(summary.averageAccuracy, 50);
  assert.equal(summary.weakChapters[0].topicName, 'Matrices & Determinants');
  assert.equal(summary.weakChapters[0].isWeak, true);
});

test('evaluateQuizAttempt applies optional competitive negative marking (+4 / -1) and preserves rule on retry', () => {
  const jeeQuiz: Quiz = {
    id: 'quiz_jee_neg',
    userId: 'u1',
    quizMode: 'pyq',
    examName: 'JEE Main',
    subjectName: 'Mathematics',
    topicName: 'Calculus',
    title: 'JEE Main Mathematics — Calculus',
    difficulty: 'mixed',
    questionCount: 3,
    negativeMarkingEnabled: true,
    negativeMarkPerWrong: 1,
    questions: [
      {
        id: 'jq1',
        questionText: 'Limit question',
        options: ['1', '2', '4', '0'],
        correctIndex: 1,
        explanation: 'Answer is 2.',
        difficulty: 'easy',
        examName: 'JEE Main',
        examYear: 2024,
        isAuthenticPyq: true,
        originLabel: '(JEE Main 2024)',
        marks: 4,
      },
      {
        id: 'jq2',
        questionText: 'Integral question',
        options: ['8/pi', '4/pi', '2/pi', '1'],
        correctIndex: 0,
        explanation: 'Answer is 8/pi.',
        difficulty: 'hard',
        examName: 'JEE Main',
        examYear: 2023,
        isAuthenticPyq: true,
        originLabel: '(JEE Main 2023)',
        marks: 4,
      },
      {
        id: 'jq3',
        questionText: 'Continuity question',
        options: ['0', '1', '2', '3'],
        correctIndex: 2,
        explanation: 'Answer is 2.',
        difficulty: 'medium',
        examName: 'JEE Main',
        examYear: 2022,
        isAuthenticPyq: true,
        originLabel: '(JEE Main 2022)',
        marks: 4,
      },
    ],
    createdAt: '2026-11-17T00:00:00Z',
  };

  // 1 correct (+4), 1 wrong (-1), 1 unanswered (0) => net 3/12
  const attempt = evaluateQuizAttempt({
    attemptId: 'att_jee_1',
    userId: 'u1',
    quiz: jeeQuiz,
    selectedAnswers: { jq1: 1, jq2: 2, jq3: null },
    timeTakenSeconds: 120,
  });

  assert.equal(attempt.marksScored, 3);
  assert.equal(attempt.totalMarks, 12);
  assert.equal(attempt.negativeMarkingEnabled, true);
  assert.equal(attempt.negativeMarkPerWrong, 1);

  const retry = buildRetryIncorrectQuiz(attempt, 'u1');
  assert.ok(retry !== null);
  assert.equal(retry.negativeMarkingEnabled, true);
  assert.equal(retry.negativeMarkPerWrong, 1);

  // All wrong => negative net marks (-2)
  const negAttempt = evaluateQuizAttempt({
    attemptId: 'att_jee_neg',
    userId: 'u1',
    quiz: jeeQuiz,
    selectedAnswers: { jq1: 0, jq2: 1, jq3: null },
    timeTakenSeconds: 60,
  });
  assert.equal(negAttempt.marksScored, -2);
});

test('splitIntoBatchSizes distributes counts evenly for parallel fast quiz generation', () => {
  assert.deepEqual(splitIntoBatchSizes(0, 8), []);
  assert.deepEqual(splitIntoBatchSizes(5, 8), [5]);
  assert.deepEqual(splitIntoBatchSizes(10, 8), [5, 5]);
  assert.deepEqual(splitIntoBatchSizes(20, 8), [7, 7, 6]);
  assert.deepEqual(splitIntoBatchSizes(40, 8), [8, 8, 8, 8, 8]);
  assert.deepEqual(splitIntoBatchSizes(50, 8), [8, 7, 7, 7, 7, 7, 7]);
});

test('dedupeQuestionsByText removes duplicate stems across parallel batches', () => {
  const items = [
    { id: '1', questionText: 'What is   d/dx(sin x)?' },
    { id: '2', questionText: 'what is d/dx(sin x)?' },
    { id: '3', questionText: 'Evaluate integral of cos x dx.' },
  ];
  const deduped = dedupeQuestionsByText(items);
  assert.equal(deduped.length, 2);
  assert.deepEqual(
    deduped.map((d) => d.id),
    ['1', '3'],
  );
});

test('computeDailyStudyGoalSummary tracks completed hours vs daily target and streak accurately', () => {
  const tasks: StudyTask[] = [
    {
      id: 't_today_done',
      userId: 'u1',
      title: 'OS Paging',
      scheduledDate: '2026-11-18',
      durationMinutes: 90,
      priority: 'high',
      status: 'completed',
      createdAt: '2026-11-18T00:00:00Z',
      updatedAt: '2026-11-18T00:00:00Z',
    },
    {
      id: 't_today_pending',
      userId: 'u1',
      title: 'DBMS B+ Tree',
      scheduledDate: '2026-11-18',
      durationMinutes: 60,
      priority: 'medium',
      status: 'pending',
      createdAt: '2026-11-18T00:00:00Z',
      updatedAt: '2026-11-18T00:00:00Z',
    },
    {
      id: 't_yest_done',
      userId: 'u1',
      title: 'CN Routing',
      scheduledDate: '2026-11-17',
      durationMinutes: 120,
      priority: 'high',
      status: 'completed',
      createdAt: '2026-11-17T00:00:00Z',
      updatedAt: '2026-11-17T00:00:00Z',
    },
    {
      id: 't_2d_done',
      userId: 'u1',
      title: 'Algorithms DP',
      scheduledDate: '2026-11-16',
      durationMinutes: 150,
      priority: 'medium',
      status: 'completed',
      createdAt: '2026-11-16T00:00:00Z',
      updatedAt: '2026-11-16T00:00:00Z',
    },
  ];

  const summary = computeDailyStudyGoalSummary(tasks, 2, '2026-11-18');
  assert.equal(summary.targetHours, 2);
  assert.equal(summary.completedMinutesToday, 90);
  assert.equal(summary.completedHoursToday, 1.5);
  assert.equal(summary.plannedMinutesToday, 150);
  assert.equal(summary.remainingMinutesToday, 30);
  assert.equal(summary.progressPercent, 75);
  assert.equal(summary.scheduledCoveragePercent, 100);
  assert.equal(summary.goalMet, false);
  assert.equal(summary.streakDays, 3);
  assert.equal(summary.sevenDayActiveDays, 3);
  assert.equal(summary.sevenDayGoalDays, 2);
  assert.equal(summary.goalStreakDays, 2);
  assert.equal(summary.bestGoalStreakDays, 2);
  assert.equal(summary.streakBadges.find((b) => b.id === 'goal-1d')?.unlocked, true);
  assert.equal(summary.streakBadges.find((b) => b.id === 'goal-3d')?.unlocked, false);
  assert.equal(summary.streakBadges.find((b) => b.id === 'goal-3d')?.progressDays, 2);
  assert.equal(summary.weeklyCompletedHours, 6);
  assert.equal(summary.last7Days.length, 7);
  assert.equal(summary.last7Days[5].metGoal, true);
  assert.equal(formatMinutesCompact(90), '1h 30m');
  assert.equal(formatMinutesCompact(120), '2h');
  assert.equal(formatMinutesCompact(45), '45m');

  // Target met / exceeded caps progress bar at 100% while preserving rawPercent & unlocks 3-Day badge
  const metSummary = computeDailyStudyGoalSummary(tasks, 1, '2026-11-18');
  assert.equal(metSummary.goalMet, true);
  assert.equal(metSummary.progressPercent, 100);
  assert.equal(metSummary.rawPercent, 150);
  assert.equal(metSummary.remainingMinutesToday, 0);
  assert.equal(metSummary.sevenDayGoalDays, 3);
  assert.equal(metSummary.goalStreakDays, 3);
  assert.equal(metSummary.bestGoalStreakDays, 3);
  assert.equal(metSummary.streakBadges.find((b) => b.id === 'goal-1d')?.unlocked, true);
  assert.equal(metSummary.streakBadges.find((b) => b.id === 'goal-3d')?.unlocked, true);
  assert.equal(metSummary.streakBadges.find((b) => b.id === 'goal-5d')?.unlocked, false);
});

test('createAcademicSummaryPdfDocument builds a valid PDF with streak, quiz trends, and improvement areas', () => {
  const tasks: StudyTask[] = [
    {
      id: 't1',
      userId: 'u1',
      subjectId: 's1',
      title: 'Operating Systems Deadlocks',
      scheduledDate: '2026-11-18',
      durationMinutes: 90,
      priority: 'high',
      status: 'completed',
      createdAt: '2026-11-18T00:00:00Z',
      updatedAt: '2026-11-18T00:00:00Z',
    },
    {
      id: 't2',
      userId: 'u1',
      subjectId: 's1',
      title: 'Virtual Memory',
      scheduledDate: '2026-11-17',
      durationMinutes: 60,
      priority: 'medium',
      status: 'completed',
      createdAt: '2026-11-17T00:00:00Z',
      updatedAt: '2026-11-17T00:00:00Z',
    },
  ];
  const subjects: Subject[] = [
    {
      id: 's1',
      userId: 'u1',
      name: 'Operating Systems',
      difficulty: 'hard',
      priority: 'high',
      knowledgeLevel: 'intermediate',
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    },
  ];
  const attempts: QuizAttempt[] = [
    {
      id: 'att_1',
      userId: 'u1',
      quizId: 'q1',
      quizTitle: 'OS Paging Drill',
      quizMode: 'pyq',
      examName: 'GATE CS',
      subjectId: 's1',
      subjectName: 'Operating Systems',
      difficulty: 'medium',
      totalQuestions: 2,
      correctCount: 1,
      incorrectCount: 1,
      unansweredCount: 0,
      scorePercent: 50,
      timeTakenSeconds: 120,
      answers: [
        {
          questionId: 'qq1',
          questionText: 'Belady anomaly occurs in?',
          options: ['LRU', 'FIFO', 'OPT', 'LFU'],
          selectedIndex: 1,
          correctIndex: 1,
          isCorrect: true,
          explanation: 'FIFO.',
          difficulty: 'easy',
          topicName: 'Page Replacement',
        },
        {
          questionId: 'qq2',
          questionText: 'EMAT formula?',
          options: ['A', 'B', 'C', 'D'],
          selectedIndex: 0,
          correctIndex: 1,
          isCorrect: false,
          explanation: 'TLB hit + miss.',
          difficulty: 'hard',
          topicName: 'TLB & Paging',
        },
      ],
      completedAt: '2026-11-18T10:00:00Z',
    },
  ];

  const reportInput = {
    profile: {
      uid: 'u1',
      fullName: 'Ada Lovelace',
      email: 'ada@example.com',
      preferredTheme: 'light' as const,
      dailyStudyHours: 1,
      preferredStudyTime: 'morning' as const,
      notificationsEnabled: true,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-18T00:00:00Z',
    },
    exams: [],
    subjects,
    topics: [],
    tasks,
    quizAttempts: attempts,
    performanceRecords: [],
    todayIso: '2026-11-18',
  };

  const snapshot = buildAcademicReportSnapshot(reportInput);
  assert.equal(snapshot.goalSummary.sevenDayActiveDays, 2);
  assert.equal(snapshot.goalSummary.goalStreakDays, 2);
  assert.equal(snapshot.quizTrendRows.length, 1);
  assert.ok(snapshot.improvementAreas.some((c) => c.topicName === 'TLB & Paging' && c.isWeak));

  const { doc, fileName } = createAcademicSummaryPdfDocument(reportInput);
  assert.equal(fileName, 'SynaptiCore_Performance_Report_2026-11-18.pdf');
  const bytes = new Uint8Array(doc.output('arraybuffer'));
  const header = String.fromCharCode(...bytes.slice(0, 5));
  assert.equal(header, '%PDF-');
  assert.ok(bytes.byteLength > 1000);
});

test('computeStudyMilestones unlocks 100 hours studied, 50 quizzes completed, and tracks partial progress', () => {
  const partialTasks: StudyTask[] = [
    {
      id: 'tm1',
      userId: 'u1',
      title: 'Block 1',
      scheduledDate: '2026-11-18',
      durationMinutes: 1500, // 25h
      priority: 'high',
      status: 'completed',
      createdAt: '2026-11-18T00:00:00Z',
      updatedAt: '2026-11-18T00:00:00Z',
    },
  ];
  const partialAttempts = Array.from({ length: 10 }, (_, idx) => ({
    id: `qa_${idx}`,
    userId: 'u1',
    quizId: 'q1',
    quizTitle: `Quiz ${idx}`,
    difficulty: 'medium' as const,
    totalQuestions: 5,
    correctCount: 4,
    incorrectCount: 1,
    unansweredCount: 0,
    scorePercent: 80,
    timeTakenSeconds: 60,
    answers: [],
    completedAt: '2026-11-18T00:00:00Z',
  }));
  const partialTopics: Topic[] = Array.from({ length: 5 }, (_, idx) => ({
    id: `tp_${idx}`,
    userId: 'u1',
    subjectId: 's1',
    title: `Topic ${idx}`,
    difficulty: 'medium' as const,
    priority: 'medium' as const,
    estimatedMinutes: 30,
    completed: true,
    createdAt: '2026-11-18T00:00:00Z',
    updatedAt: '2026-11-18T00:00:00Z',
  }));

  const mid = computeStudyMilestones(partialTasks, partialAttempts, partialTopics, 15);
  assert.equal(mid.find((m) => m.id === 'milestone-quizzes-3')?.unlocked, true);
  assert.equal(mid.find((m) => m.id === 'milestone-hours-25')?.unlocked, true);
  assert.equal(mid.find((m) => m.id === 'milestone-hours-100')?.unlocked, false);
  assert.equal(mid.find((m) => m.id === 'milestone-hours-100')?.progressPercent, 25);
  assert.equal(mid.find((m) => m.id === 'milestone-quizzes-50')?.unlocked, false);
  assert.equal(mid.find((m) => m.id === 'milestone-quizzes-50')?.progressPercent, 20);
  assert.equal(mid.find((m) => m.id === 'milestone-streak-30')?.progressPercent, 50);

  // Reach 100 hours studied & 50 quizzes completed
  const fullTasks: StudyTask[] = [
    ...partialTasks,
    {
      id: 'tm2',
      userId: 'u1',
      title: 'Deep marathon',
      scheduledDate: '2026-11-17',
      durationMinutes: 4500, // +75h => 100h total
      priority: 'high',
      status: 'completed',
      createdAt: '2026-11-17T00:00:00Z',
      updatedAt: '2026-11-17T00:00:00Z',
    },
  ];
  const fullAttempts = Array.from({ length: 50 }, (_, idx) => ({
    ...partialAttempts[0],
    id: `qa_full_${idx}`,
  }));

  const unlocked = computeStudyMilestones(fullTasks, fullAttempts, partialTopics, 30);
  assert.equal(unlocked.find((m) => m.id === 'milestone-hours-100')?.unlocked, true);
  assert.equal(unlocked.find((m) => m.id === 'milestone-quizzes-50')?.unlocked, true);
  assert.equal(unlocked.find((m) => m.id === 'milestone-streak-30')?.unlocked, true);
});

test('flashcard helpers compute mastery stats, transition recall decisions, and filter study queues', () => {
  const deck: FlashcardDeck = {
    id: 'fcd_1',
    userId: 'u1',
    materialTitle: 'Operating Systems Notes',
    title: 'OS Recall',
    cardCount: 4,
    cards: [
      { id: 'c1', front: 'Q1', back: 'A1', topicTag: 'Deadlocks', difficulty: 'easy' },
      { id: 'c2', front: 'Q2', back: 'A2', topicTag: 'Paging', difficulty: 'medium' },
      { id: 'c3', front: 'Q3', back: 'A3', topicTag: 'TLB', difficulty: 'hard' },
      { id: 'c4', front: 'Q4', back: 'A4', topicTag: 'Scheduling', difficulty: 'medium' },
    ],
    masteredCardIds: ['c1'],
    reviewCardIds: ['c2'],
    createdAt: '2026-11-18T00:00:00Z',
    updatedAt: '2026-11-18T00:00:00Z',
  };

  const initialStats = computeDeckMasteryStats(deck);
  assert.equal(initialStats.totalCards, 4);
  assert.equal(initialStats.masteredCount, 1);
  assert.equal(initialStats.reviewCount, 1);
  assert.equal(initialStats.unseenCount, 2);
  assert.equal(initialStats.masteryPercent, 25);

  // Move c2 from review to mastered
  const afterMaster = applyCardRecallDecision(deck, 'c2', 'mastered');
  assert.deepEqual(afterMaster.masteredCardIds.sort(), ['c1', 'c2']);
  assert.deepEqual(afterMaster.reviewCardIds, []);

  // Move c1 from mastered back to review
  const afterReview = applyCardRecallDecision(
    { ...deck, ...afterMaster },
    'c1',
    'review',
  );
  assert.deepEqual(afterReview.masteredCardIds, ['c2']);
  assert.deepEqual(afterReview.reviewCardIds, ['c1']);

  assert.deepEqual(
    buildStudyQueue(deck.cards, afterReview.masteredCardIds, afterReview.reviewCardIds, 'review').map(
      (c) => c.id,
    ),
    ['c1'],
  );
  assert.deepEqual(
    buildStudyQueue(deck.cards, afterReview.masteredCardIds, afterReview.reviewCardIds, 'unseen').map(
      (c) => c.id,
    ),
    ['c3', 'c4'],
  );
});

test('offlineDb helpers deduplicate merged cached items and build material/quiz cache entries cleanly', () => {
  const material: StudyMaterial = {
    id: 'mat_os_1',
    userId: 'u1',
    subjectId: 'sub_os',
    subjectName: 'Operating Systems',
    title: 'Deadlocks & Banker Algorithm',
    description: 'Core notes',
    fileName: 'deadlocks.pdf',
    serverFileId: 'file_1',
    fileSizeBytes: 2048,
    extractedTextPreview: 'Coffman conditions for deadlock...',
    pageCount: 4,
    createdAt: '2026-11-18T00:00:00Z',
    updatedAt: '2026-11-18T00:00:00Z',
  };

  const matEntry = buildOfflineMaterialEntry({
    userId: 'u1',
    material,
    textContent: 'Full extracted deadlock text',
  });
  assert.equal(matEntry.id, 'mat_os_1');
  assert.equal(matEntry.userId, 'u1');
  assert.equal(matEntry.textContent, 'Full extracted deadlock text');
  assert.equal(matEntry.pdfSizeBytes, 2048);

  const quiz: Quiz = {
    id: 'quiz_pyq_offline',
    userId: 'u1',
    quizMode: 'pyq',
    title: 'KCET Calculus PYQ',
    difficulty: 'mixed',
    questionCount: 1,
    questions: [
      {
        id: 'pq_1',
        questionText: 'Derivative of sin x?',
        options: ['cos x', '-cos x', 'sin x', '-sin x'],
        correctIndex: 0,
        explanation: 'd/dx(sin x) = cos x',
        difficulty: 'easy',
      },
    ],
    createdAt: '2026-11-18T00:00:00Z',
  };

  const quizEntry = buildOfflineQuizEntry({ userId: 'u1', quiz });
  assert.equal(quizEntry.id, 'quiz_pyq_offline');
  assert.equal(quizEntry.isPinnedOffline, true);
  assert.equal(quizEntry.quiz.questions.length, 1);

  const merged = mergeOfflineCachedItems(
    [{ id: 'a', val: 1 }, { id: 'b', val: 2 }],
    [{ id: 'b', val: 99 }, { id: 'c', val: 3 }],
  );
  assert.deepEqual(merged, [
    { id: 'a', val: 1 },
    { id: 'b', val: 2 },
    { id: 'c', val: 3 },
  ]);
});

test('speech dictation helpers assemble final/interim transcripts and format permission errors', () => {
  assert.equal(appendDictatedTranscript('', '  what is   deadlock  '), 'what is deadlock');
  assert.equal(
    appendDictatedTranscript('Explain Bankers algorithm', 'with an example'),
    'Explain Bankers algorithm with an example',
  );
  assert.equal(
    appendDictatedTranscript('Question:\n', 'Solve x^2 = 9'),
    'Question:\nSolve x^2 = 9',
  );

  const mockEvent = {
    resultIndex: 0,
    results: {
      length: 2,
      0: { isFinal: true, length: 1, 0: { transcript: 'Explain Gauss law' } },
      1: { isFinal: false, length: 1, 0: { transcript: 'for spheres' } },
    },
  };
  assert.deepEqual(extractSpeechTranscriptSegments(mockEvent), {
    finalSegment: 'Explain Gauss law',
    interimSegment: 'for spheres',
  });

  assert.match(formatSpeechErrorMessage('not-allowed'), /Microphone access was denied/i);
  assert.match(formatSpeechErrorMessage('no-speech'), /No speech was detected/i);
  assert.equal(formatSpeechErrorMessage('aborted'), '');
});

test('pomodoro helpers clamp settings, format MM:SS countdowns, and cycle focus/short/long breaks', () => {
  const settings = clampPomodoroSettings({
    focusMinutes: 50,
    shortBreakMinutes: 0, // clamps to 1
    longBreakMinutes: 200, // clamps to 90
    sessionsUntilLongBreak: 4,
  });
  assert.equal(settings.focusMinutes, 50);
  assert.equal(settings.shortBreakMinutes, 1);
  assert.equal(settings.longBreakMinutes, 90);
  assert.equal(getPhaseDurationSeconds('focus', settings), 3000);
  assert.equal(formatCountdown(1500), '25:00');
  assert.equal(formatCountdown(65), '01:05');
  assert.equal(computeProgressRatio(750, 1500), 0.5);

  // Session 1..3 focus -> shortBreak, session 4 focus -> longBreak
  const after1 = getNextPhaseAfterCompletion('focus', 0, settings);
  assert.equal(after1.nextPhase, 'shortBreak');
  assert.equal(after1.nextCompletedFocusCount, 1);

  const afterBreak = getNextPhaseAfterCompletion('shortBreak', 1, settings);
  assert.equal(afterBreak.nextPhase, 'focus');
  assert.equal(afterBreak.nextCompletedFocusCount, 1);

  const after4 = getNextPhaseAfterCompletion('focus', 3, settings);
  assert.equal(after4.nextPhase, 'longBreak');
  assert.equal(after4.nextCompletedFocusCount, 4);
});




