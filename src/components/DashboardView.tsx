import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  Calendar,
  CheckCircle2,
  Circle,
  Plus,
  Upload,
  BrainCircuit,
  RefreshCw,
  AlertCircle,
  FileCheck2,
  BookOpen,
  Target,
  Flame,
  Award,
  Trophy,
  Lock,
  Clock,
  Medal,
  GraduationCap,
  BookCheck,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import type { NavSection } from '../types/study';
import { formatIsoDate } from '../utils/planner';
import {
  computeDailyStudyGoalSummary,
  computeDashboardStats,
  computeStudyMilestones,
  computeSubjectPerformance,
  computeWeeklyActivity,
  formatMinutesCompact,
  formatShortChartLabel,
} from '../utils/analytics';

interface DashboardViewProps {
  onNavigate: (section: NavSection) => void;
}

interface AiRecommendation {
  title: string;
  rationale: string;
  actionStep: string;
}

const WORKSPACE_ACCENT_IMG =
  '/src/assets/images/workspace_banner_accent_1794995253692.jpg';

export const DashboardView: React.FC<DashboardViewProps> = ({ onNavigate }) => {
  const {
    mode,
    profile,
    exams,
    subjects,
    topics,
    tasks,
    quizAttempts,
    toggleTaskStatus,
    updateUserProfile,
    loadSampleDataForAccount,
    getAuthHeaders,
  } = useStudy();

  const todayIso = useMemo(() => formatIsoDate(new Date()), []);
  const todayReadable = useMemo(
    () =>
      new Date().toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      }),
    [],
  );

  const stats = useMemo(
    () => computeDashboardStats(exams, subjects, tasks, topics, quizAttempts, todayIso),
    [exams, subjects, tasks, topics, quizAttempts, todayIso],
  );

  const weeklyActivity = useMemo(
    () => computeWeeklyActivity(tasks, todayIso, 7),
    [tasks, todayIso],
  );

  const dailyGoalSummary = useMemo(
    () => computeDailyStudyGoalSummary(tasks, profile?.dailyStudyHours ?? 4, todayIso),
    [tasks, profile?.dailyStudyHours, todayIso],
  );

  const studyMilestones = useMemo(
    () => computeStudyMilestones(tasks, quizAttempts, topics, dailyGoalSummary.streakDays),
    [tasks, quizAttempts, topics, dailyGoalSummary.streakDays],
  );

  const targetHourOptions = useMemo(() => {
    const presets = [1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 10, 12];
    if (!presets.includes(dailyGoalSummary.targetHours)) {
      return [...presets, dailyGoalSummary.targetHours].sort((a, b) => a - b);
    }
    return presets;
  }, [dailyGoalSummary.targetHours]);

  const subjectPerf = useMemo(
    () => computeSubjectPerformance(subjects, topics, tasks, quizAttempts),
    [subjects, topics, tasks, quizAttempts],
  );

  const quizTrends = useMemo(() => {
    return [...quizAttempts]
      .sort((a, b) => a.completedAt.localeCompare(b.completedAt))
      .slice(-8)
      .map((a, i) => ({
        name: `#${i + 1}`,
        title: a.quizTitle,
        score: a.scorePercent,
      }));
  }, [quizAttempts]);

  const taskStatusData = useMemo(
    () => [
      { name: 'Completed', value: stats.completedTasks, color: '#16A34A' },
      { name: 'Pending', value: stats.pendingTasks, color: '#4F46E5' },
    ],
    [stats.completedTasks, stats.pendingTasks],
  );

  const todaysTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.scheduledDate === todayIso)
        .sort((a, b) => (a.startTime || '09:00').localeCompare(b.startTime || '09:00')),
    [tasks, todayIso],
  );

  const recentAttempts = useMemo(
    () =>
      [...quizAttempts]
        .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
        .slice(0, 4),
    [quizAttempts],
  );

  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [recommendations, setRecommendations] = useState<AiRecommendation[]>([]);
  const [seeding, setSeeding] = useState(false);
  const [bannerImgFailed, setBannerImgFailed] = useState(false);
  const [savingTarget, setSavingTarget] = useState(false);
  const [targetSavedNotice, setTargetSavedNotice] = useState(false);

  const handleUpdateDailyTarget = async (nextHours: number) => {
    if (!Number.isFinite(nextHours) || nextHours < 0.5 || nextHours > 18) return;
    setSavingTarget(true);
    setTargetSavedNotice(false);
    try {
      await updateUserProfile({ dailyStudyHours: nextHours });
      setTargetSavedNotice(true);
      window.setTimeout(() => setTargetSavedNotice(false), 2200);
    } finally {
      setSavingTarget(false);
    }
  };

  const handleFetchAiRecommendations = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const headers = await getAuthHeaders();
      const summary = {
        upcomingExam: stats.nextExam
          ? { title: stats.nextExam.title, daysRemaining: stats.nextExamDaysRemaining }
          : null,
        completedTasks: stats.completedTasks,
        pendingTasks: stats.pendingTasks,
        subjects: subjectPerf.map((s) => ({
          name: s.subjectName,
          topicCompletionPercent: s.topicCompletionPercent,
          avgQuizScore: s.avgQuizScore,
        })),
      };

      const res = await fetch('/api/planner/recommendations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ summary }),
      });
      const data = (await res.json()) as {
        error?: string;
        recommendations?: AiRecommendation[];
      };
      if (!res.ok || !Array.isArray(data.recommendations)) {
        throw new Error(data.error || 'Could not retrieve AI study recommendations.');
      }
      setRecommendations(data.recommendations);
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Unable to fetch AI recommendations.',
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleSeedAccount = async () => {
    setSeeding(true);
    try {
      await loadSampleDataForAccount();
    } finally {
      setSeeding(false);
    }
  };

  const isBrandNewAccount =
    mode === 'firebase' &&
    exams.length === 0 &&
    subjects.length === 0 &&
    tasks.length === 0;

  return (
    <div className="space-y-6">
      {/* Editorial Welcome Banner + Framed Study Accent */}
      <section className="editorial-surface overflow-hidden grid grid-cols-1 xl:grid-cols-12 items-stretch">
        <div className="xl:col-span-9 p-6 sm:p-7 flex flex-col justify-between gap-5">
          <div>
            <p className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {todayReadable}
            </p>
            <h2 className="mt-1.5 font-editorial text-2xl sm:text-[1.85rem] font-semibold tracking-tight text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
              Welcome back, {profile?.fullName || 'Student'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
              {stats.nextExam
                ? `Next scheduled examination: ${stats.nextExam.title} in ${stats.nextExamDaysRemaining} day${stats.nextExamDaysRemaining === 1 ? '' : 's'}.`
                : 'Add an upcoming examination to anchor your personalized study schedule.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('planner')}
              className="px-4 py-2 text-sm font-medium rounded-xl border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-[#090E1A] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Plan Study</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('materials')}
              className="px-4 py-2 text-sm font-medium rounded-xl border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-[#090E1A] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>Upload PDF</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('pyq')}
              className="px-4 py-2 text-sm font-medium rounded-xl border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-[#090E1A] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FileCheck2 className="w-4 h-4" />
              <span>PYQ Drill</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('quiz')}
              className="px-4 py-2 text-sm font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs shadow-indigo-600/20"
            >
              <BrainCircuit className="w-4 h-4" />
              <span>Generate Quiz</span>
            </button>
          </div>
        </div>

        <div className="hidden xl:block xl:col-span-3 relative bg-[#0B1120] overflow-hidden border-l border-slate-200/80 dark:border-slate-800/80">
          {!bannerImgFailed ? (
            <>
              <img
                src={WORKSPACE_ACCENT_IMG}
                alt="Architectural library reading room ambiance"
                referrerPolicy="no-referrer"
                onError={() => setBannerImgFailed(true)}
                className="w-full h-full object-cover opacity-80"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#070B14]/85 via-[#070B14]/25 to-transparent"
              />
              <div className="absolute bottom-4 left-4 right-4 text-white">
                <p className="font-mono text-[11px] text-indigo-300 tabular-nums">
                  {stats.studyProgressPercent}% Syllabus &amp; Tasks Done
                </p>
                <p className="text-xs text-slate-200 mt-0.5">
                  Daily focus ledger active
                </p>
              </div>
            </>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-slate-900 to-indigo-950 text-white">
              <BookOpen className="w-7 h-7 text-indigo-300 mb-2" />
              <p className="text-xs font-medium text-slate-200">Daily Focus Active</p>
            </div>
          )}
        </div>
      </section>

      {isBrandNewAccount && (
        <div className="editorial-surface border-indigo-200 dark:border-indigo-900/60 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Your workspace is ready
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
              Start adding your own exams and subjects, or load a sample CS Engineering study pack to explore immediately.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSeedAccount}
            disabled={seeding}
            className="px-4 py-2 text-sm font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {seeding ? 'Loading...' : 'Load Sample Study Pack'}
          </button>
        </div>
      )}

      {/* Consolidated 6-Metric Hairline Ledger Strip */}
      <section
        aria-label="Study summary metrics"
        className="editorial-surface grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-slate-800/80"
      >
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Examinations
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {stats.totalExams}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {stats.upcomingExamsCount} upcoming
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Subjects
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {stats.totalSubjects}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {topics.length} total topics
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Study Tasks
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {stats.totalTasks}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {stats.completedTasks} done · {stats.pendingTasks} pending
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Study Progress
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-indigo-600 dark:text-indigo-400">
            {stats.studyProgressPercent}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Tasks &amp; topics
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Quiz Average
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {stats.averageQuizScore !== null ? `${stats.averageQuizScore}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {quizAttempts.length} attempt{quizAttempts.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Next Countdown
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {stats.nextExamDaysRemaining !== null ? `${stats.nextExamDaysRemaining}d` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
            {stats.nextExam ? stats.nextExam.title : 'No upcoming exam'}
          </p>
        </div>
      </section>

      {/* Daily Study Goal Tracker */}
      <section
        aria-label="Daily study goal tracker"
        className="editorial-surface p-6 space-y-5"
      >
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Daily Study Goal Tracker
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Completed today vs. daily target · Total logged:{' '}
              <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-200">
                {dailyGoalSummary.totalCompletedHoursAllTime.toFixed(1)}h
              </span>{' '}
              · 7-day total:{' '}
              <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-200">
                {dailyGoalSummary.weeklyCompletedHours.toFixed(1)}h
              </span>
              <span className="text-slate-400 dark:text-slate-500">
                /{dailyGoalSummary.weeklyTargetHours.toFixed(1)}h
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div
              aria-label="7-day study streak counter"
              className="flex flex-wrap items-center gap-3 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <span className="inline-flex items-center gap-1.5">
                <Flame
                  className={`w-4 h-4 shrink-0 ${
                    dailyGoalSummary.streakDays > 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-slate-400'
                  }`}
                />
                <span className="font-mono tabular-nums font-semibold">
                  {dailyGoalSummary.sevenDayActiveDays}/7
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  7-day study streak
                </span>
              </span>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                |
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Award
                  className={`w-4 h-4 shrink-0 ${
                    dailyGoalSummary.goalStreakDays > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-400'
                  }`}
                />
                <span className="font-mono tabular-nums font-semibold">
                  {dailyGoalSummary.goalStreakDays}d
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  consecutive goals
                </span>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="daily-goal-target-select"
                className="text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap"
              >
                Daily Target
              </label>
              <select
                id="daily-goal-target-select"
                value={dailyGoalSummary.targetHours}
                disabled={savingTarget}
                onChange={(e) => void handleUpdateDailyTarget(Number(e.target.value))}
                className="editorial-input px-2.5 py-1.5 text-xs font-mono font-medium tabular-nums cursor-pointer min-h-[36px]"
              >
                {targetHourOptions.map((hrs) => (
                  <option key={hrs} value={hrs}>
                    {hrs.toFixed(1)}h / day
                  </option>
                ))}
              </select>
              {targetSavedNotice && (
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                  Saved
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Progress Bar & Today's Breakdown */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                {dailyGoalSummary.completedHoursToday.toFixed(1)}h
              </span>
              <span className="text-sm text-slate-500 dark:text-slate-400">
                of{' '}
                <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-200">
                  {dailyGoalSummary.targetHours.toFixed(1)}h
                </span>{' '}
                daily goal
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs">
              {dailyGoalSummary.goalMet ? (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Daily Target Achieved ({dailyGoalSummary.rawPercent}%)</span>
                </span>
              ) : (
                <span className="font-medium text-slate-600 dark:text-slate-300">
                  <span className="font-mono tabular-nums font-semibold text-indigo-600 dark:text-indigo-400">
                    {dailyGoalSummary.progressPercent}%
                  </span>{' '}
                  · {formatMinutesCompact(dailyGoalSummary.remainingMinutesToday)} remaining today
                </span>
              )}
            </div>
          </div>

          <div
            role="progressbar"
            aria-label="Daily study hours progress"
            aria-valuenow={dailyGoalSummary.progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            className="relative h-3 w-full rounded-full bg-slate-100 dark:bg-slate-800/90 overflow-hidden"
          >
            {dailyGoalSummary.scheduledCoveragePercent > dailyGoalSummary.progressPercent && (
              <div
                aria-hidden="true"
                style={{ width: `${dailyGoalSummary.scheduledCoveragePercent}%` }}
                className="absolute inset-y-0 left-0 rounded-full bg-indigo-200/80 dark:bg-indigo-900/60 transition-all duration-300"
              />
            )}
            <div
              style={{ width: `${dailyGoalSummary.progressPercent}%` }}
              className={`relative h-full rounded-full transition-all duration-300 ${
                dailyGoalSummary.goalMet
                  ? 'bg-emerald-600 dark:bg-emerald-500'
                  : 'bg-indigo-600 dark:bg-indigo-500'
              }`}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Completed today:{' '}
              <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                {formatMinutesCompact(dailyGoalSummary.completedMinutesToday)}
              </span>{' '}
              · Scheduled today:{' '}
              <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                {formatMinutesCompact(dailyGoalSummary.plannedMinutesToday)}
              </span>
            </span>

            {dailyGoalSummary.plannedMinutesToday < dailyGoalSummary.targetMinutes && (
              <button
                type="button"
                onClick={() => onNavigate('planner')}
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer whitespace-nowrap"
              >
                Schedule remaining study blocks
              </button>
            )}
          </div>
        </div>

        {/* 7-Day Consistency Ledger */}
        <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800/80 space-y-5">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                7-Day Study Streak &amp; Daily Target Consistency
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                  {dailyGoalSummary.streakDays}d
                </span>{' '}
                active run ·{' '}
                <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                  {dailyGoalSummary.sevenDayGoalDays}/7
                </span>{' '}
                daily goals reached
              </p>
            </div>
            <div className="grid grid-cols-7 gap-2 sm:gap-3">
              {dailyGoalSummary.last7Days.map((day) => {
                const isToday = day.date === todayIso;
                return (
                  <div key={day.date} className="space-y-1.5 text-center">
                    <div className="h-12 w-full rounded-lg bg-slate-100 dark:bg-slate-800/80 flex items-end overflow-hidden p-0.5">
                      <div
                        title={`${day.weekdayLabel} (${day.label}): ${day.completedHours.toFixed(1)}h / ${dailyGoalSummary.targetHours.toFixed(1)}h`}
                        style={{
                          height: `${day.completedMinutes > 0 ? Math.max(14, day.percentOfTarget) : 0}%`,
                        }}
                        className={`w-full rounded-md transition-all duration-300 ${
                          day.metGoal
                            ? 'bg-emerald-600 dark:bg-emerald-500'
                            : day.completedMinutes > 0
                              ? 'bg-indigo-600 dark:bg-indigo-500'
                              : 'bg-transparent'
                        }`}
                      />
                    </div>
                    <div className="flex items-center justify-center gap-1">
                      {day.metGoal ? (
                        <CheckCircle2
                          aria-label={`${day.weekdayLabel} daily goal reached`}
                          className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
                        />
                      ) : day.completedMinutes > 0 ? (
                        <Flame
                          aria-label={`${day.weekdayLabel} active study`}
                          className="w-3 h-3 text-indigo-500 dark:text-indigo-400 shrink-0"
                        />
                      ) : (
                        <span
                          aria-label={`${day.weekdayLabel} no study logged`}
                          className="text-[10px] text-slate-400 dark:text-slate-600 leading-none"
                        >
                          —
                        </span>
                      )}
                      <span
                        className={`text-[11px] leading-tight ${
                          isToday
                            ? 'font-semibold text-indigo-600 dark:text-indigo-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {day.weekdayLabel}
                      </span>
                    </div>
                    <p className="font-mono text-[11px] tabular-nums text-slate-700 dark:text-slate-300">
                      {day.completedHours > 0 ? `${day.completedHours.toFixed(1)}h` : '0h'}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Consecutive Daily Goal Badges */}
          <div
            aria-label="Consecutive daily goal badges"
            className="pt-4 border-t border-slate-200/80 dark:border-slate-800/80"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Consecutive Daily Goal Badges
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                  {dailyGoalSummary.streakBadges.filter((b) => b.unlocked).length}/
                  {dailyGoalSummary.streakBadges.length}
                </span>{' '}
                badges unlocked · Best consecutive run:{' '}
                <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                  {dailyGoalSummary.bestGoalStreakDays}d
                </span>
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-slate-800/80 border border-slate-200/80 dark:border-slate-800/80 rounded-xl overflow-hidden">
              {dailyGoalSummary.streakBadges.map((badge) => {
                const IconComponent =
                  badge.targetDays === 1
                    ? CheckCircle2
                    : badge.targetDays === 3
                      ? Flame
                      : badge.targetDays === 5
                        ? Award
                        : Trophy;

                return (
                  <div
                    key={badge.id}
                    data-badge-unlocked={badge.unlocked ? 'true' : 'false'}
                    className={`p-3.5 flex items-center gap-3 transition-colors ${
                      badge.unlocked
                        ? 'bg-emerald-50/60 dark:bg-emerald-950/25'
                        : 'bg-slate-50/40 dark:bg-[#090E1A]/40'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                        badge.unlocked
                          ? 'bg-emerald-600/10 border-emerald-600/30 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/35 dark:text-emerald-300'
                          : 'bg-slate-100 border-slate-200 text-slate-400 dark:bg-slate-800/80 dark:border-slate-700 dark:text-slate-500'
                      }`}
                    >
                      {badge.unlocked ? (
                        <IconComponent className="w-4 h-4" />
                      ) : (
                        <Lock className="w-3.5 h-3.5" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p
                          className={`text-xs font-semibold truncate ${
                            badge.unlocked
                              ? 'text-slate-900 dark:text-white'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {badge.title}
                        </p>
                        <span
                          className={`font-mono text-[11px] tabular-nums font-medium shrink-0 ${
                            badge.unlocked
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-500 dark:text-slate-500'
                          }`}
                        >
                          {badge.unlocked
                            ? 'Unlocked'
                            : `${badge.progressDays}/${badge.targetDays}d`}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {badge.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Long-Term Study Milestone Achievements */}
          <div
            aria-label="Study Milestone"
            className="pt-4 border-t border-slate-200/80 dark:border-slate-800/80"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Medal className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Study Milestone
                </p>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                  {studyMilestones.filter((m) => m.unlocked).length}/{studyMilestones.length}
                </span>{' '}
                long-term milestones unlocked
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {studyMilestones.map((milestone) => {
                const MilestoneIcon =
                  milestone.id === 'milestone-hours-100'
                    ? GraduationCap
                    : milestone.category === 'hours'
                      ? Clock
                      : milestone.id === 'milestone-quizzes-50'
                        ? Trophy
                        : milestone.category === 'quizzes'
                          ? BrainCircuit
                          : milestone.category === 'topics'
                            ? BookCheck
                            : Flame;

                const formattedCurrent =
                  milestone.unitLabel === 'h'
                    ? milestone.currentValue.toFixed(1)
                    : String(milestone.currentValue);

                return (
                  <div
                    key={milestone.id}
                    data-milestone-id={milestone.id}
                    data-milestone-unlocked={milestone.unlocked ? 'true' : 'false'}
                    className={`p-4 rounded-xl border transition-colors flex flex-col justify-between gap-3 ${
                      milestone.unlocked
                        ? 'border-emerald-200/90 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20'
                        : 'border-slate-200/80 dark:border-slate-800/80 bg-slate-50/50 dark:bg-[#090E1A]/50'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                          milestone.unlocked
                            ? 'bg-emerald-600/10 border-emerald-600/30 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/35 dark:text-emerald-300'
                            : 'bg-white border-slate-200/90 text-slate-500 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-400'
                        }`}
                      >
                        <MilestoneIcon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {milestone.title}
                          </p>
                          {milestone.unlocked ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Unlocked</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                              <Lock className="w-3 h-3" />
                              <span>{milestone.progressPercent}%</span>
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 mt-0.5 truncate">
                          {milestone.badgeName}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                          {milestone.description}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        <span>
                          {formattedCurrent} / {milestone.targetValue} {milestone.unitLabel}
                        </span>
                        <span>
                          {milestone.unlocked ? 'Completed' : `${milestone.progressPercent}%`}
                        </span>
                      </div>
                      <div
                        role="progressbar"
                        aria-label={`${milestone.title} progress`}
                        aria-valuenow={milestone.progressPercent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        className="h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden"
                      >
                        <div
                          style={{ width: `${milestone.progressPercent}%` }}
                          className={`h-full rounded-full transition-all duration-300 ${
                            milestone.unlocked
                              ? 'bg-emerald-600 dark:bg-emerald-500'
                              : 'bg-indigo-600 dark:bg-indigo-500'
                          }`}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Asymmetric 7/5 Split: Today's Schedule + Recent Quiz Results */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 editorial-surface p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-slate-800/80">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Today&apos;s Study Schedule
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {todaysTasks.length} scheduled block{todaysTasks.length === 1 ? '' : 's'} for{' '}
                <span className="font-mono tabular-nums">{todayIso}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('planner')}
              className="text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer whitespace-nowrap"
            >
              Open Planner
            </button>
          </div>

          {todaysTasks.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <Calendar className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm text-slate-600 dark:text-slate-400">
                No study tasks scheduled for today yet.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('planner')}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 transition-colors cursor-pointer"
              >
                Generate Today&apos;s Plan
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
              {todaysTasks.map((task) => {
                const isDone = task.status === 'completed';
                return (
                  <li
                    key={task.id}
                    className="py-3.5 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => toggleTaskStatus(task)}
                        aria-label={`Mark "${task.title}" as ${isDone ? 'pending' : 'completed'}`}
                        className="mt-0.5 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer shrink-0"
                      >
                        {isDone ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Circle className="w-5 h-5" />
                        )}
                      </button>
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-medium truncate ${
                            isDone
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {task.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {task.subjectName || 'General'} ·{' '}
                          <span className="font-mono tabular-nums">
                            {task.startTime || 'Flexible'} ({task.durationMinutes}m)
                          </span>{' '}
                          · {task.priority} priority
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                        isDone
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {isDone ? 'Completed' : 'Pending'}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="lg:col-span-5 editorial-surface p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-slate-800/80">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Recent Quiz Results
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Latest evaluated attempts
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer whitespace-nowrap"
            >
              View All
            </button>
          </div>

          {recentAttempts.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <BrainCircuit className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm text-slate-600 dark:text-slate-400">
                No quiz attempts recorded yet.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('quiz')}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 transition-colors cursor-pointer"
              >
                Take First AI Quiz
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
              {recentAttempts.map((att) => (
                <li
                  key={att.id}
                  className="py-3.5 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {att.quizTitle}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {att.subjectName || 'General'} · {att.difficulty} ·{' '}
                      <span className="font-mono tabular-nums">
                        {att.correctCount}/{att.totalQuestions}
                      </span>
                    </p>
                  </div>
                  <span
                    className={`font-mono text-sm font-semibold tabular-nums shrink-0 ${
                      att.scorePercent >= 75
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : att.scorePercent >= 50
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {att.scorePercent}%
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Interactive Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="editorial-surface p-6">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Weekly Study Activity (Minutes)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Completed vs. planned study minutes across the last 7 days
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
              <span>Planned</span>
              <span className="text-indigo-600 dark:text-indigo-400 font-semibold">
                Completed
              </span>
            </div>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyActivity}>
                <defs>
                  <linearGradient id="dashIndigoBar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#4F46E5" stopOpacity={1} />
                    <stop offset="100%" stopColor="#6366F1" stopOpacity={0.8} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" opacity={0.14} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="plannedMinutes" name="Planned (min)" fill="#94A3B8" opacity={0.45} radius={[4, 4, 0, 0]} />
                <Bar dataKey="completedMinutes" name="Completed (min)" fill="url(#dashIndigoBar)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="editorial-surface p-6">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Subject-Wise Mastery &amp; Quiz Scores
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Topic completion percentage and quiz score average by subject
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] shrink-0">
              <span className="text-sky-600 dark:text-sky-400 font-medium">Syllabus %</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-medium">Quiz Avg %</span>
            </div>
          </div>
          <div className="h-60 w-full">
            {subjectPerf.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">
                Add subjects and topics to visualize subject performance.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={subjectPerf} margin={{ left: 0, right: 8, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" opacity={0.14} />
                  <XAxis
                    dataKey="subjectName"
                    interval={0}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => formatShortChartLabel(String(v), 13)}
                  />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Bar
                    dataKey="topicCompletionPercent"
                    name="Syllabus %"
                    fill="#0284C7"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="avgQuizScore"
                    name="Quiz Avg %"
                    fill="#16A34A"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="editorial-surface p-6">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Quiz Score Trend
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-4">
            Score progression across recent evaluated quizzes
          </p>
          <div className="h-56 w-full">
            {quizTrends.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">
                Complete quizzes to plot your score trend.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={quizTrends}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" opacity={0.14} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="score"
                    name="Score %"
                    stroke="#4F46E5"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: '#4F46E5', strokeWidth: 0 }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="editorial-surface p-6">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Task Completion Ratio
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Completed vs. pending tasks across your planner
              </p>
            </div>
            <span className="font-mono text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300">
              {stats.completedTasks}/{stats.totalTasks}
            </span>
          </div>
          <div className="h-56 w-full flex items-center justify-center">
            {stats.totalTasks === 0 ? (
              <p className="text-sm text-slate-500">
                Create or generate study tasks to view completion ratio.
              </p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={taskStatusData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={54}
                    outerRadius={82}
                    paddingAngle={3}
                    strokeWidth={0}
                  >
                    {taskStatusData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      </div>

      {/* On-Demand AI Study Coach Recommendations */}
      <section className="editorial-surface p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              AI Study Recommendations
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Generated on demand from your actual exam dates, task progress, and quiz scores
            </p>
          </div>
          <button
            type="button"
            onClick={handleFetchAiRecommendations}
            disabled={aiLoading}
            className="px-4 py-2 text-sm font-medium rounded-xl border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-[#090E1A] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${aiLoading ? 'animate-spin' : ''}`} />
            <span>{aiLoading ? 'Analyzing Records...' : 'Get AI Recommendations'}</span>
          </button>
        </div>

        {aiError && (
          <div
            role="alert"
            className="p-3.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 flex items-center justify-between gap-3 text-sm text-red-800 dark:text-red-200"
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{aiError}</span>
            </span>
            <button
              type="button"
              onClick={handleFetchAiRecommendations}
              className="text-xs font-semibold underline shrink-0 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {recommendations.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200/80 dark:divide-slate-800/80 pt-4 border-t border-slate-200/80 dark:border-slate-800">
            {recommendations.map((rec, idx) => (
              <div
                key={idx}
                className="py-3 md:py-0 md:px-5 first:md:pl-0 last:md:pr-0 space-y-1.5"
              >
                <p className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400 font-semibold">
                  0{idx + 1}. Focus Area
                </p>
                <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  {rec.title}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {rec.rationale}
                </p>
                <p className="text-xs font-medium text-indigo-700 dark:text-indigo-300 pt-1">
                  Next step: {rec.actionStep}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
