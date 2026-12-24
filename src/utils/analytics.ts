import type {
  Exam,
  QuizAttempt,
  StudyTask,
  Subject,
  Topic,
} from '../types/study';
import { addDaysIso, calculateDaysRemaining } from './planner';

export interface DashboardStats {
  totalExams: number;
  upcomingExamsCount: number;
  totalSubjects: number;
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  studyProgressPercent: number;
  nextExam: Exam | null;
  nextExamDaysRemaining: number | null;
  averageQuizScore: number | null;
}

export function computeDashboardStats(
  exams: Exam[],
  subjects: Subject[],
  tasks: StudyTask[],
  topics: Topic[],
  attempts: QuizAttempt[],
  todayIso: string,
): DashboardStats {
  const upcomingExams = exams
    .filter((e) => e.status === 'upcoming' && e.examDate >= todayIso)
    .sort((a, b) => a.examDate.localeCompare(b.examDate));

  const nextExam = upcomingExams[0] ?? null;
  const nextExamDaysRemaining = nextExam
    ? calculateDaysRemaining(nextExam.examDate, todayIso)
    : null;

  const completedTasks = tasks.filter((t) => t.status === 'completed').length;
  const pendingTasks = tasks.length - completedTasks;

  const completedTopics = topics.filter((t) => t.completed).length;
  const totalWorkUnits = tasks.length + topics.length;
  const completedWorkUnits = completedTasks + completedTopics;
  const studyProgressPercent =
    totalWorkUnits > 0 ? Math.round((completedWorkUnits / totalWorkUnits) * 100) : 0;

  const averageQuizScore =
    attempts.length > 0
      ? Math.round(
          attempts.reduce((sum, a) => sum + a.scorePercent, 0) / attempts.length,
        )
      : null;

  return {
    totalExams: exams.length,
    upcomingExamsCount: upcomingExams.length,
    totalSubjects: subjects.length,
    totalTasks: tasks.length,
    completedTasks,
    pendingTasks,
    studyProgressPercent,
    nextExam,
    nextExamDaysRemaining,
    averageQuizScore,
  };
}

export interface DailyActivityPoint {
  date: string;
  label: string;
  completedMinutes: number;
  plannedMinutes: number;
  completedHours: number;
}

export function computeWeeklyActivity(
  tasks: StudyTask[],
  todayIso: string,
  days = 7,
): DailyActivityPoint[] {
  const startIso = addDaysIso(todayIso, -(days - 1));
  const points: DailyActivityPoint[] = [];

  for (let i = 0; i < days; i++) {
    const dateIso = addDaysIso(startIso, i);
    const dayTasks = tasks.filter((t) => t.scheduledDate === dateIso);
    const completedMinutes = dayTasks
      .filter((t) => t.status === 'completed')
      .reduce((acc, t) => acc + t.durationMinutes, 0);
    const plannedMinutes = dayTasks.reduce((acc, t) => acc + t.durationMinutes, 0);

    const [, m, d] = dateIso.split('-');
    points.push({
      date: dateIso,
      label: `${m}/${d}`,
      completedMinutes,
      plannedMinutes,
      completedHours: Number((completedMinutes / 60).toFixed(1)),
    });
  }

  return points;
}

export interface SubjectPerformancePoint {
  subjectId: string;
  subjectName: string;
  topicCompletionPercent: number;
  completedTopics: number;
  totalTopics: number;
  avgQuizScore: number | null;
  quizCount: number;
  studyHoursCompleted: number;
}

export function computeSubjectPerformance(
  subjects: Subject[],
  topics: Topic[],
  tasks: StudyTask[],
  attempts: QuizAttempt[],
): SubjectPerformancePoint[] {
  return subjects.map((subj) => {
    const subjTopics = topics.filter((t) => t.subjectId === subj.id);
    const completedTopics = subjTopics.filter((t) => t.completed).length;
    const topicCompletionPercent =
      subjTopics.length > 0
        ? Math.round((completedTopics / subjTopics.length) * 100)
        : 0;

    const subjAttempts = attempts.filter(
      (a) =>
        a.subjectId === subj.id ||
        (a.subjectName && a.subjectName.toLowerCase() === subj.name.toLowerCase()),
    );
    const avgQuizScore =
      subjAttempts.length > 0
        ? Math.round(
            subjAttempts.reduce((sum, a) => sum + a.scorePercent, 0) /
              subjAttempts.length,
          )
        : null;

    const studyMinutes = tasks
      .filter((t) => t.subjectId === subj.id && t.status === 'completed')
      .reduce((sum, t) => sum + t.durationMinutes, 0);

    return {
      subjectId: subj.id,
      subjectName: subj.name,
      topicCompletionPercent,
      completedTopics,
      totalTopics: subjTopics.length,
      avgQuizScore,
      quizCount: subjAttempts.length,
      studyHoursCompleted: Number((studyMinutes / 60).toFixed(1)),
    };
  });
}

export interface PerformanceInsight {
  id: string;
  kind: 'strength' | 'focus' | 'consistency';
  title: string;
  detail: string;
}

/**
 * Generates strictly data-grounded insights. Never fabricates recommendations
 * when insufficient student records exist.
 */
export function computeDataGroundedInsights(
  subjectPerf: SubjectPerformancePoint[],
  tasks: StudyTask[],
  attempts: QuizAttempt[],
): PerformanceInsight[] {
  const insights: PerformanceInsight[] = [];

  const withScores = subjectPerf.filter((s) => s.avgQuizScore !== null);
  if (withScores.length >= 1) {
    const sorted = [...withScores].sort(
      (a, b) => (b.avgQuizScore ?? 0) - (a.avgQuizScore ?? 0),
    );
    const strongest = sorted[0];
    if (strongest && (strongest.avgQuizScore ?? 0) >= 75) {
      insights.push({
        id: `strength-${strongest.subjectId}`,
        kind: 'strength',
        title: `Strong performance in ${strongest.subjectName}`,
        detail: `Averaging ${strongest.avgQuizScore}% across ${strongest.quizCount} quiz attempt${strongest.quizCount === 1 ? '' : 's'}.`,
      });
    }

    const weakest = sorted[sorted.length - 1];
    if (weakest && (weakest.avgQuizScore ?? 100) < 70) {
      insights.push({
        id: `focus-${weakest.subjectId}`,
        kind: 'focus',
        title: `${weakest.subjectName} needs extra review`,
        detail: `Average quiz score is ${weakest.avgQuizScore}% (${weakest.topicCompletionPercent}% topics completed). Schedule an extra revision block.`,
      });
    }
  }

  // Topic lag insight if any subject has topics < 40% complete while tasks exist
  const laggingSubject = subjectPerf.find(
    (s) => s.totalTopics >= 2 && s.topicCompletionPercent < 40 && s.avgQuizScore === null,
  );
  if (laggingSubject) {
    insights.push({
      id: `lag-${laggingSubject.subjectId}`,
      kind: 'focus',
      title: `Pending syllabus in ${laggingSubject.subjectName}`,
      detail: `${laggingSubject.completedTopics} of ${laggingSubject.totalTopics} topics completed (${laggingSubject.topicCompletionPercent}%).`,
    });
  }

  if (tasks.length > 0) {
    const done = tasks.filter((t) => t.status === 'completed').length;
    const rate = Math.round((done / tasks.length) * 100);
    insights.push({
      id: 'consistency-overall',
      kind: rate >= 70 ? 'strength' : 'consistency',
      title: `Schedule adherence at ${rate}%`,
      detail: `${done} of ${tasks.length} planned study tasks completed${attempts.length > 0 ? ` and ${attempts.length} quizzes evaluated` : ''}.`,
    });
  }

  return insights;
}

export function formatShortChartLabel(label: string, maxLen = 13): string {
  const clean = label.trim();
  if (clean.length <= maxLen) return clean;
  const words = clean.split(/\s+/);
  if (words.length >= 2) {
    const initials = words
      .filter((w) => !['&', 'and', 'of', 'the', 'to', 'in'].includes(w.toLowerCase()))
      .map((w) => w[0]?.toUpperCase() || '')
      .join('');
    if (initials.length >= 2 && initials.length <= 5) {
      return initials;
    }
  }
  return `${clean.slice(0, maxLen - 1)}…`;
}

export interface DailyGoalDayPoint {
  date: string;
  label: string;
  weekdayLabel: string;
  completedMinutes: number;
  completedHours: number;
  percentOfTarget: number;
  metGoal: boolean;
}

export interface GoalStreakBadge {
  id: string;
  title: string;
  targetDays: number;
  unlocked: boolean;
  progressDays: number;
  description: string;
}

export interface DailyStudyGoalSummary {
  targetHours: number;
  targetMinutes: number;
  completedMinutesToday: number;
  completedHoursToday: number;
  plannedMinutesToday: number;
  plannedHoursToday: number;
  remainingMinutesToday: number;
  remainingHoursToday: number;
  progressPercent: number;
  rawPercent: number;
  scheduledCoveragePercent: number;
  goalMet: boolean;
  totalCompletedMinutesAllTime: number;
  totalCompletedHoursAllTime: number;
  weeklyCompletedHours: number;
  weeklyTargetHours: number;
  streakDays: number;
  sevenDayActiveDays: number;
  sevenDayGoalDays: number;
  goalStreakDays: number;
  bestGoalStreakDays: number;
  streakBadges: GoalStreakBadge[];
  last7Days: DailyGoalDayPoint[];
}

export function formatMinutesCompact(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function computeDailyStudyGoalSummary(
  tasks: StudyTask[],
  dailyTargetHours: number,
  todayIso: string,
): DailyStudyGoalSummary {
  const targetHours =
    Number.isFinite(dailyTargetHours) && dailyTargetHours >= 0.5 && dailyTargetHours <= 18
      ? Math.round(dailyTargetHours * 10) / 10
      : 4;
  const targetMinutes = Math.max(30, Math.round(targetHours * 60));

  const completedByDate = new Map<string, number>();
  let totalCompletedMinutesAllTime = 0;
  let plannedMinutesToday = 0;

  for (const task of tasks) {
    const mins = Math.max(0, task.durationMinutes || 0);
    if (task.scheduledDate === todayIso) {
      plannedMinutesToday += mins;
    }
    if (task.status === 'completed') {
      totalCompletedMinutesAllTime += mins;
      completedByDate.set(
        task.scheduledDate,
        (completedByDate.get(task.scheduledDate) ?? 0) + mins,
      );
    }
  }

  const completedMinutesToday = completedByDate.get(todayIso) ?? 0;
  const remainingMinutesToday = Math.max(0, targetMinutes - completedMinutesToday);
  const rawPercent = Math.round((completedMinutesToday / targetMinutes) * 100);
  const progressPercent = Math.min(100, rawPercent);
  const scheduledCoveragePercent = Math.min(
    100,
    Math.round((plannedMinutesToday / targetMinutes) * 100),
  );

  // Build last 7 days consistency window ending today
  const startIso = addDaysIso(todayIso, -6);
  const last7Days: DailyGoalDayPoint[] = [];
  let weeklyCompletedMinutes = 0;
  let sevenDayActiveDays = 0;
  let sevenDayGoalDays = 0;

  for (let i = 0; i < 7; i++) {
    const dateIso = addDaysIso(startIso, i);
    const completedMinutes = completedByDate.get(dateIso) ?? 0;
    weeklyCompletedMinutes += completedMinutes;
    const metGoal = completedMinutes >= targetMinutes;
    if (completedMinutes > 0) sevenDayActiveDays += 1;
    if (metGoal) sevenDayGoalDays += 1;

    const [, m, d] = dateIso.split('-');
    const [yNum, mNum, dNum] = dateIso.split('-').map(Number);
    const weekdayLabel =
      dateIso === todayIso
        ? 'Today'
        : new Date(Date.UTC(yNum, (mNum || 1) - 1, dNum || 1)).toLocaleDateString('en-US', {
            weekday: 'short',
            timeZone: 'UTC',
          });

    last7Days.push({
      date: dateIso,
      label: `${m}/${d}`,
      weekdayLabel,
      completedMinutes,
      completedHours: Number((completedMinutes / 60).toFixed(1)),
      percentOfTarget: Math.min(100, Math.round((completedMinutes / targetMinutes) * 100)),
      metGoal,
    });
  }

  // Consecutive active study days streak (active today, or continuing from yesterday if today not started yet)
  let streakDays = 0;
  const startOffset = completedMinutesToday > 0 ? 0 : -1;
  for (let offset = startOffset; offset >= -365; offset--) {
    const dIso = addDaysIso(todayIso, offset);
    if ((completedByDate.get(dIso) ?? 0) > 0) {
      streakDays += 1;
    } else {
      break;
    }
  }

  // Consecutive days reaching daily target (active today if met, else continuing from yesterday)
  let goalStreakDays = 0;
  const goalStartOffset = completedMinutesToday >= targetMinutes ? 0 : -1;
  for (let offset = goalStartOffset; offset >= -365; offset--) {
    const dIso = addDaysIso(todayIso, offset);
    if ((completedByDate.get(dIso) ?? 0) >= targetMinutes) {
      goalStreakDays += 1;
    } else {
      break;
    }
  }

  // Best consecutive daily-goal run across the 7-day window (and current goal streak)
  let currentWindowRun = 0;
  let bestWindowRun = 0;
  for (const day of last7Days) {
    if (day.metGoal) {
      currentWindowRun += 1;
      if (currentWindowRun > bestWindowRun) bestWindowRun = currentWindowRun;
    } else {
      currentWindowRun = 0;
    }
  }
  const bestGoalStreakDays = Math.max(goalStreakDays, bestWindowRun);

  const badgeSpecs: Array<{
    id: string;
    title: string;
    targetDays: number;
    description: string;
  }> = [
    {
      id: 'goal-1d',
      title: 'Target Met',
      targetDays: 1,
      description: '1 day at daily goal',
    },
    {
      id: 'goal-3d',
      title: '3-Day Habit',
      targetDays: 3,
      description: '3 consecutive goal days',
    },
    {
      id: 'goal-5d',
      title: '5-Day Focus',
      targetDays: 5,
      description: '5 consecutive goal days',
    },
    {
      id: 'goal-7d',
      title: '7-Day Mastery',
      targetDays: 7,
      description: '7 consecutive goal days',
    },
  ];

  const streakBadges: GoalStreakBadge[] = badgeSpecs.map((spec) => ({
    ...spec,
    unlocked: bestGoalStreakDays >= spec.targetDays,
    progressDays: Math.min(spec.targetDays, bestGoalStreakDays),
  }));

  return {
    targetHours,
    targetMinutes,
    completedMinutesToday,
    completedHoursToday: Number((completedMinutesToday / 60).toFixed(1)),
    plannedMinutesToday,
    plannedHoursToday: Number((plannedMinutesToday / 60).toFixed(1)),
    remainingMinutesToday,
    remainingHoursToday: Number((remainingMinutesToday / 60).toFixed(1)),
    progressPercent,
    rawPercent,
    scheduledCoveragePercent,
    goalMet: completedMinutesToday >= targetMinutes,
    totalCompletedMinutesAllTime,
    totalCompletedHoursAllTime: Number((totalCompletedMinutesAllTime / 60).toFixed(1)),
    weeklyCompletedHours: Number((weeklyCompletedMinutes / 60).toFixed(1)),
    weeklyTargetHours: Number((targetHours * 7).toFixed(1)),
    streakDays,
    sevenDayActiveDays,
    sevenDayGoalDays,
    goalStreakDays,
    bestGoalStreakDays,
    streakBadges,
    last7Days,
  };
}

export interface StudyMilestone {
  id: string;
  category: 'hours' | 'quizzes' | 'topics' | 'streak';
  title: string;
  badgeName: string;
  description: string;
  currentValue: number;
  targetValue: number;
  unitLabel: string;
  progressPercent: number;
  unlocked: boolean;
}

export function computeStudyMilestones(
  tasks: StudyTask[],
  quizAttempts: QuizAttempt[],
  topics: Topic[],
  streakDays: number,
): StudyMilestone[] {
  const totalMinutes = tasks
    .filter((t) => t.status === 'completed')
    .reduce((sum, t) => sum + Math.max(0, t.durationMinutes || 0), 0);
  const totalHours = Number((totalMinutes / 60).toFixed(1));
  const completedQuizzes = quizAttempts.length;
  const completedTopics = topics.filter((t) => t.completed).length;
  const bestStreak = Math.max(0, Math.round(streakDays));

  const specs: Array<{
    id: string;
    category: StudyMilestone['category'];
    title: string;
    badgeName: string;
    description: string;
    currentValue: number;
    targetValue: number;
    unitLabel: string;
  }> = [
    {
      id: 'milestone-quizzes-3',
      category: 'quizzes',
      title: '3 Quizzes Completed',
      badgeName: 'Assessment Starter',
      description: 'Complete 3 evaluated practice or PYQ quizzes',
      currentValue: completedQuizzes,
      targetValue: 3,
      unitLabel: 'quizzes',
    },
    {
      id: 'milestone-hours-25',
      category: 'hours',
      title: '25 Hours Studied',
      badgeName: 'Focused Scholar',
      description: 'Log 25 cumulative hours of completed study blocks',
      currentValue: totalHours,
      targetValue: 25,
      unitLabel: 'h',
    },
    {
      id: 'milestone-hours-100',
      category: 'hours',
      title: '100 Hours Studied',
      badgeName: 'Century Scholar',
      description: 'Reach 100 cumulative hours of disciplined study',
      currentValue: totalHours,
      targetValue: 100,
      unitLabel: 'h',
    },
    {
      id: 'milestone-quizzes-50',
      category: 'quizzes',
      title: '50 Quizzes Completed',
      badgeName: 'Exam Tactician',
      description: 'Complete 50 evaluated quizzes across subjects',
      currentValue: completedQuizzes,
      targetValue: 50,
      unitLabel: 'quizzes',
    },
    {
      id: 'milestone-topics-20',
      category: 'topics',
      title: '20 Topics Mastered',
      badgeName: 'Syllabus Architect',
      description: 'Mark 20 syllabus topics as completed',
      currentValue: completedTopics,
      targetValue: 20,
      unitLabel: 'topics',
    },
    {
      id: 'milestone-streak-30',
      category: 'streak',
      title: '30-Day Study Streak',
      badgeName: 'Unbroken Habit',
      description: 'Maintain an active study streak for 30 consecutive days',
      currentValue: bestStreak,
      targetValue: 30,
      unitLabel: 'days',
    },
  ];

  return specs.map((spec) => {
    const unlocked = spec.currentValue >= spec.targetValue;
    const progressPercent = Math.min(
      100,
      Math.round((spec.currentValue / spec.targetValue) * 100),
    );
    return {
      ...spec,
      unlocked,
      progressPercent,
    };
  });
}


