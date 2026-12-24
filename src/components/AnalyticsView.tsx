import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LineChart,
  Line,
} from 'recharts';
import { AlertTriangle, CheckCircle2, FileDown, Info, Sparkles } from 'lucide-react';
import { useStudy, type PyqAiRecommendationsResponse } from '../context/StudyContext';
import { formatIsoDate } from '../utils/planner';
import { computePyqPerformanceSummary } from '../utils/pyq';
import {
  computeDailyStudyGoalSummary,
  computeDashboardStats,
  computeDataGroundedInsights,
  computeSubjectPerformance,
  computeWeeklyActivity,
  formatShortChartLabel,
} from '../utils/analytics';
import { downloadAcademicSummaryPdf } from '../utils/pdfReport';

export const AnalyticsView: React.FC = () => {
  const {
    profile,
    exams,
    subjects,
    topics,
    tasks,
    quizAttempts,
    performanceRecords,
    fetchPyqAiRecommendations,
  } = useStudy();
  const [activityWindow, setActivityWindow] = useState<7 | 30>(7);
  const [aiRecLoading, setAiRecLoading] = useState(false);
  const [aiRecError, setAiRecError] = useState<string | null>(null);
  const [aiRecs, setAiRecs] = useState<PyqAiRecommendationsResponse | null>(null);
  const [pdfExporting, setPdfExporting] = useState(false);
  const [pdfFeedback, setPdfFeedback] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const todayIso = useMemo(() => formatIsoDate(new Date()), []);

  const stats = useMemo(
    () => computeDashboardStats(exams, subjects, tasks, topics, quizAttempts, todayIso),
    [exams, subjects, tasks, topics, quizAttempts, todayIso],
  );

  const activityData = useMemo(
    () => computeWeeklyActivity(tasks, todayIso, activityWindow),
    [tasks, todayIso, activityWindow],
  );

  const subjectPerf = useMemo(
    () => computeSubjectPerformance(subjects, topics, tasks, quizAttempts),
    [subjects, topics, tasks, quizAttempts],
  );

  const pyqSummary = useMemo(
    () => computePyqPerformanceSummary(quizAttempts, performanceRecords),
    [quizAttempts, performanceRecords],
  );

  const quizHistorySeries = useMemo(
    () =>
      [...quizAttempts]
        .sort((a, b) => a.completedAt.localeCompare(b.completedAt))
        .map((a, idx) => ({
          attempt: `#${idx + 1}`,
          title: a.quizTitle,
          score: a.scorePercent,
          subject: a.subjectName || 'General',
        })),
    [quizAttempts],
  );

  const insights = useMemo(
    () => computeDataGroundedInsights(subjectPerf, tasks, quizAttempts),
    [subjectPerf, tasks, quizAttempts],
  );

  const totalStudyHours = useMemo(() => {
    const mins = tasks
      .filter((t) => t.status === 'completed')
      .reduce((acc, t) => acc + t.durationMinutes, 0);
    return Number((mins / 60).toFixed(1));
  }, [tasks]);

  const consistencyPercent = useMemo(() => {
    if (tasks.length === 0) return 0;
    return Math.round((stats.completedTasks / tasks.length) * 100);
  }, [tasks.length, stats.completedTasks]);

  const dailyGoalSummary = useMemo(
    () => computeDailyStudyGoalSummary(tasks, profile?.dailyStudyHours ?? 4, todayIso),
    [tasks, profile?.dailyStudyHours, todayIso],
  );

  const handleLoadAiRecs = async () => {
    setAiRecLoading(true);
    setAiRecError(null);
    try {
      const data = await fetchPyqAiRecommendations();
      setAiRecs(data);
    } catch (err) {
      setAiRecError(
        err instanceof Error ? err.message : 'Unable to generate AI recommendations.',
      );
    } finally {
      setAiRecLoading(false);
    }
  };

  const handleExportPdfReport = () => {
    setPdfExporting(true);
    setPdfError(null);
    setPdfFeedback(null);
    try {
      const fileName = downloadAcademicSummaryPdf({
        profile,
        exams,
        subjects,
        topics,
        tasks,
        quizAttempts,
        performanceRecords,
        todayIso,
        aiCoach: aiRecs
          ? {
              coachSummary: aiRecs.coachSummary,
              weakTopics: aiRecs.weakTopics,
              revisionTopics: aiRecs.revisionTopics,
            }
          : null,
      });
      setPdfFeedback(`Downloaded ${fileName}`);
      window.setTimeout(() => setPdfFeedback(null), 3500);
    } catch (err) {
      setPdfError(
        err instanceof Error ? err.message : 'Unable to generate PDF summary report.',
      );
    } finally {
      setPdfExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Analytics Report Toolbar */}
      <section className="editorial-surface p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-editorial text-xl font-semibold text-slate-900 dark:text-white">
            Academic Performance Report
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            7-day streak:{' '}
            <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-200">
              {dailyGoalSummary.sevenDayActiveDays}/7 days
            </span>{' '}
            · Consecutive goals:{' '}
            <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-200">
              {dailyGoalSummary.goalStreakDays}d
            </span>{' '}
            · Export streak, quiz trends &amp; improvement areas as PDF
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {pdfFeedback && (
            <span
              role="status"
              className="text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1"
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{pdfFeedback}</span>
            </span>
          )}
          <button
            type="button"
            onClick={handleExportPdfReport}
            disabled={pdfExporting}
            className="px-4 py-2 text-sm font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60 transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 shadow-xs shadow-indigo-600/20"
          >
            <FileDown className="w-4 h-4" />
            <span>{pdfExporting ? 'Generating PDF...' : 'Download Summary PDF'}</span>
          </button>
        </div>
      </section>

      {pdfError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-800 dark:text-red-200"
        >
          {pdfError}
        </div>
      )}

      {/* Consolidated 4-Column Hairline Analytics Ledger */}
      <section
        aria-label="Analytics summary metrics"
        className="editorial-surface grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-slate-800/80"
      >
        <div className="p-5 sm:p-6">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Overall Study Progress
          </p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
            {stats.studyProgressPercent}%
          </p>
        </div>

        <div className="p-5 sm:p-6">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Completed Study Hours
          </p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {totalStudyHours}h
          </p>
        </div>

        <div className="p-5 sm:p-6">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Schedule Consistency
          </p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {consistencyPercent}%
          </p>
        </div>

        <div className="p-5 sm:p-6">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Average Quiz Score
          </p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {stats.averageQuizScore !== null ? `${stats.averageQuizScore}%` : '—'}
          </p>
        </div>
      </section>

      {/* Data-Grounded Insights */}
      <section className="editorial-surface p-6 space-y-4">
        <div>
          <h2 className="font-editorial text-xl font-semibold text-slate-900 dark:text-white">
            Strengths &amp; Focus Areas
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Derived strictly from your completed tasks, topic progress, and evaluated quiz attempts
          </p>
        </div>

        {insights.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Not enough study records yet to identify strong or weak subjects. Complete study tasks and quizzes to unlock insights.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200/80 dark:divide-slate-800/80 pt-4 border-t border-slate-200/80 dark:border-slate-800">
            {insights.map((ins) => (
              <div
                key={ins.id}
                className="py-3 md:py-0 md:px-5 first:md:pl-0 last:md:pr-0 space-y-1.5"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  {ins.kind === 'strength' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : ins.kind === 'focus' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  ) : (
                    <Info className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  )}
                  <span>{ins.title}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {ins.detail}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Chapter-Level PYQ Accuracy & Weak Topics */}
      <section className="editorial-surface p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Chapter-Wise Accuracy &amp; Weak Topic Detection
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              {pyqSummary.totalAttempts} evaluated attempt{pyqSummary.totalAttempts === 1 ? '' : 's'}
              {pyqSummary.latestVsPreviousDelta !== null
                ? ` · Latest vs previous: ${pyqSummary.latestVsPreviousDelta >= 0 ? '+' : ''}${pyqSummary.latestVsPreviousDelta}%`
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLoadAiRecs}
            disabled={aiRecLoading || quizAttempts.length === 0}
            className="px-4 py-2 text-xs sm:text-sm font-medium rounded-xl border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-[#090E1A] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Sparkles className={`w-4 h-4 ${aiRecLoading ? 'animate-pulse' : ''}`} />
            <span>
              {aiRecLoading ? 'Analyzing Chapters...' : 'AI Weak-Chapter Plan'}
            </span>
          </button>
        </div>

        {aiRecError && (
          <div
            role="alert"
            className="p-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-800 dark:text-red-200 flex items-center justify-between gap-3"
          >
            <span>{aiRecError}</span>
            <button
              type="button"
              onClick={handleLoadAiRecs}
              className="font-semibold underline cursor-pointer shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {aiRecs && (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 space-y-2 text-xs">
            <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
              {aiRecs.coachSummary}
            </p>
            {aiRecs.revisionTopics.length > 0 && (
              <p className="text-slate-600 dark:text-slate-400">
                <strong className="text-slate-800 dark:text-slate-200">
                  Suggested Revision Topics:{' '}
                </strong>
                {aiRecs.revisionTopics.join(' · ')}
              </p>
            )}
          </div>
        )}

        {pyqSummary.weakChapters.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Complete PYQ or AI quizzes to inspect chapter-by-chapter accuracy and weak-topic trends.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-4">Chapter / Topic</th>
                  <th className="py-2.5 px-3">Examination</th>
                  <th className="py-2.5 px-3">Subject</th>
                  <th className="py-2.5 px-3 text-right">Questions</th>
                  <th className="py-2.5 px-3 text-right">Accuracy</th>
                  <th className="py-2.5 pl-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80 text-sm">
                {pyqSummary.weakChapters.slice(0, 8).map((ch) => (
                  <tr
                    key={`${ch.examName}-${ch.subjectName}-${ch.topicName}`}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/35"
                  >
                    <td className="py-3 pr-4 font-medium text-slate-900 dark:text-white">
                      {ch.topicName}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300">
                      {ch.examName}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300">
                      {ch.subjectName}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs tabular-nums text-right text-slate-600 dark:text-slate-300">
                      {ch.correct}/{ch.attempted}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs font-semibold tabular-nums text-right">
                      <span
                        className={
                          ch.accuracyPercent >= 75
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : ch.accuracyPercent >= 50
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-red-700 dark:text-red-400'
                        }
                      >
                        {ch.accuracyPercent}%
                      </span>
                    </td>
                    <td className="py-3 pl-3 text-right text-xs font-medium whitespace-nowrap">
                      <span
                        className={
                          ch.isWeak
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }
                      >
                        {ch.isWeak ? 'Needs Revision' : 'On Track'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Weekly / Monthly Study Activity */}
      <section className="editorial-surface p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Study Activity ({activityWindow === 7 ? 'Weekly' : 'Monthly'})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Completed study hours over the selected window
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 rounded-xl self-start">
            <button
              type="button"
              onClick={() => setActivityWindow(7)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer transition-colors ${
                activityWindow === 7
                  ? 'bg-white dark:bg-[#182238] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              7 Days
            </button>
            <button
              type="button"
              onClick={() => setActivityWindow(30)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer transition-colors ${
                activityWindow === 30
                  ? 'bg-white dark:bg-[#182238] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              30 Days
            </button>
          </div>
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={activityData}>
              <defs>
                <linearGradient id="analyticsAreaFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#4F46E5" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#4F46E5" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" opacity={0.14} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
              <Tooltip />
              <Area
                type="monotone"
                dataKey="completedHours"
                name="Completed Hours"
                stroke="#4F46E5"
                strokeWidth={2.5}
                fill="url(#analyticsAreaFill)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Subject Performance + Quiz History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="editorial-surface p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Subject-Wise Performance Breakdown
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Topic completion vs. average quiz accuracy per subject
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] shrink-0">
              <span className="text-sky-600 dark:text-sky-400 font-medium">Syllabus %</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-medium">Quiz Avg %</span>
            </div>
          </div>
          <div className="h-64 w-full">
            {subjectPerf.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">
                Add subjects to compare performance.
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

        <section className="editorial-surface p-6 space-y-4">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Quiz Score History
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Chronological quiz percentage across all attempts
            </p>
          </div>
          <div className="h-64 w-full">
            {quizHistorySeries.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">
                Complete quizzes to plot historical scores.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={quizHistorySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" opacity={0.14} />
                  <XAxis dataKey="attempt" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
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
      </div>
    </div>
  );
};
