import { jsPDF } from 'jspdf';
import type {
  Exam,
  PerformanceRecord,
  QuizAttempt,
  StudyTask,
  Subject,
  Topic,
  UserProfile,
} from '../types/study';
import {
  computeDailyStudyGoalSummary,
  computeDashboardStats,
  computeDataGroundedInsights,
  computeSubjectPerformance,
  type DailyStudyGoalSummary,
  type DashboardStats,
  type PerformanceInsight,
  type SubjectPerformancePoint,
} from './analytics';
import { computePyqPerformanceSummary, type PyqPerformanceSummary } from './pyq';

export interface AcademicReportAiCoach {
  coachSummary: string;
  weakTopics: string[];
  revisionTopics: string[];
}

export interface AcademicReportInput {
  profile: UserProfile | null;
  exams: Exam[];
  subjects: Subject[];
  topics: Topic[];
  tasks: StudyTask[];
  quizAttempts: QuizAttempt[];
  performanceRecords: PerformanceRecord[];
  todayIso: string;
  aiCoach?: AcademicReportAiCoach | null;
}

export interface AcademicReportSnapshot {
  studentName: string;
  studentEmail: string;
  generatedDateIso: string;
  stats: DashboardStats;
  goalSummary: DailyStudyGoalSummary;
  subjectPerformance: SubjectPerformancePoint[];
  pyqSummary: PyqPerformanceSummary;
  insights: PerformanceInsight[];
  consistencyPercent: number;
  quizTrendRows: Array<{
    index: number;
    title: string;
    subject: string;
    scorePercent: number;
    correctCount: number;
    totalQuestions: number;
    completedDate: string;
  }>;
  improvementAreas: Array<{
    topicName: string;
    subjectName: string;
    examName: string;
    accuracyPercent: number;
    correct: number;
    attempted: number;
    isWeak: boolean;
  }>;
  aiCoach: AcademicReportAiCoach | null;
}

export function buildAcademicReportSnapshot(
  input: AcademicReportInput,
): AcademicReportSnapshot {
  const {
    profile,
    exams,
    subjects,
    topics,
    tasks,
    quizAttempts,
    performanceRecords,
    todayIso,
    aiCoach = null,
  } = input;

  const stats = computeDashboardStats(
    exams,
    subjects,
    tasks,
    topics,
    quizAttempts,
    todayIso,
  );
  const goalSummary = computeDailyStudyGoalSummary(
    tasks,
    profile?.dailyStudyHours ?? 4,
    todayIso,
  );
  const subjectPerformance = computeSubjectPerformance(
    subjects,
    topics,
    tasks,
    quizAttempts,
  );
  const pyqSummary = computePyqPerformanceSummary(quizAttempts, performanceRecords);
  const insights = computeDataGroundedInsights(
    subjectPerformance,
    tasks,
    quizAttempts,
  );

  const consistencyPercent =
    tasks.length > 0 ? Math.round((stats.completedTasks / tasks.length) * 100) : 0;

  const quizTrendRows = [...quizAttempts]
    .sort((a, b) => a.completedAt.localeCompare(b.completedAt))
    .slice(-10)
    .map((att, idx) => ({
      index: idx + 1,
      title: att.quizTitle,
      subject: att.subjectName || 'General',
      scorePercent: att.scorePercent,
      correctCount: att.correctCount,
      totalQuestions: att.totalQuestions,
      completedDate: att.completedAt.slice(0, 10),
    }));

  const improvementAreas = pyqSummary.weakChapters.slice(0, 10);

  return {
    studentName: profile?.fullName || 'Student',
    studentEmail: profile?.email || '',
    generatedDateIso: todayIso,
    stats,
    goalSummary,
    subjectPerformance,
    pyqSummary,
    insights,
    consistencyPercent,
    quizTrendRows,
    improvementAreas,
    aiCoach,
  };
}

function sanitizePdfText(text: string): string {
  // jsPDF standard Helvetica handles WinAnsi / ASCII safely; replace unsupported symbols cleanly
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00B7/g, '|')
    .replace(/[^\x20-\x7E]/g, ' ');
}

export function createAcademicSummaryPdfDocument(
  input: AcademicReportInput,
): { doc: jsPDF; snapshot: AcademicReportSnapshot; fileName: string } {
  const snapshot = buildAcademicReportSnapshot(input);
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 42;
  const contentWidth = pageWidth - marginX * 2;
  let cursorY = 44;

  const ensureSpace = (neededPt: number) => {
    if (cursorY + neededPt > pageHeight - 48) {
      doc.addPage();
      cursorY = 44;
    }
  };

  const drawSectionHeading = (title: string, subtitle?: string) => {
    ensureSpace(44);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(sanitizePdfText(title), marginX, cursorY);
    cursorY += 14;
    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text(sanitizePdfText(subtitle), marginX, cursorY);
      cursorY += 12;
    }
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.75);
    doc.line(marginX, cursorY, marginX + contentWidth, cursorY);
    cursorY += 14;
  };

  // --- Header Band ---
  doc.setFillColor(79, 70, 229);
  doc.rect(marginX, cursorY - 10, 4, 42, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text('SynaptiCore Academic Performance Report', marginX + 14, cursorY + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  const metaLine = `${snapshot.studentName}${snapshot.studentEmail ? ` (${snapshot.studentEmail})` : ''}  |  Generated: ${snapshot.generatedDateIso}  |  Daily Goal: ${snapshot.goalSummary.targetHours.toFixed(1)}h/day`;
  doc.text(sanitizePdfText(metaLine), marginX + 14, cursorY + 24);
  cursorY += 50;

  // --- 1. Executive Summary Grid ---
  const cardGap = 10;
  const cardW = (contentWidth - cardGap * 3) / 4;
  const cardH = 52;
  const summaryCards = [
    {
      label: 'Study Progress',
      value: `${snapshot.stats.studyProgressPercent}%`,
      sub: `${snapshot.stats.completedTasks}/${snapshot.stats.totalTasks} tasks done`,
    },
    {
      label: 'Total Study Hours',
      value: `${snapshot.goalSummary.totalCompletedHoursAllTime.toFixed(1)}h`,
      sub: `Today: ${snapshot.goalSummary.completedHoursToday.toFixed(1)}h / ${snapshot.goalSummary.targetHours.toFixed(1)}h`,
    },
    {
      label: '7-Day Study Streak',
      value: `${snapshot.goalSummary.sevenDayActiveDays}/7 days`,
      sub: `Goal streak: ${snapshot.goalSummary.goalStreakDays}d (best ${snapshot.goalSummary.bestGoalStreakDays}d)`,
    },
    {
      label: 'Quiz Average',
      value:
        snapshot.stats.averageQuizScore !== null
          ? `${snapshot.stats.averageQuizScore}%`
          : '--',
      sub: `${input.quizAttempts.length} evaluated attempt${input.quizAttempts.length === 1 ? '' : 's'}`,
    },
  ];

  summaryCards.forEach((card, idx) => {
    const x = marginX + idx * (cardW + cardGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, cursorY, cardW, cardH, 6, 6, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(sanitizePdfText(card.label), x + 9, cursorY + 15);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(sanitizePdfText(card.value), x + 9, cursorY + 32);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(sanitizePdfText(card.sub), x + 9, cursorY + 45);
  });
  cursorY += cardH + 22;

  // --- 2. Current Study Streak & 7-Day Goal Consistency ---
  drawSectionHeading(
    'Study Streak & 7-Day Consistency',
    `Schedule consistency: ${snapshot.consistencyPercent}% | Active run: ${snapshot.goalSummary.streakDays}d | 7-day total: ${snapshot.goalSummary.weeklyCompletedHours.toFixed(1)}h / ${snapshot.goalSummary.weeklyTargetHours.toFixed(1)}h`,
  );

  const dayColW = contentWidth / 7;
  ensureSpace(64);
  snapshot.goalSummary.last7Days.forEach((day, idx) => {
    const x = marginX + idx * dayColW;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x + 2, cursorY, dayColW - 4, 44, 4, 4, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(sanitizePdfText(day.weekdayLabel), x + 8, cursorY + 14);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(sanitizePdfText(`${day.completedHours.toFixed(1)}h`), x + 8, cursorY + 26);

    doc.setFontSize(7);
    if (day.metGoal) {
      doc.setTextColor(22, 163, 74);
      doc.text('Goal Met', x + 8, cursorY + 38);
    } else if (day.completedMinutes > 0) {
      doc.setTextColor(79, 70, 229);
      doc.text('Active', x + 8, cursorY + 38);
    } else {
      doc.setTextColor(148, 163, 184);
      doc.text('Rest', x + 8, cursorY + 38);
    }
  });
  cursorY += 54;

  const unlockedBadges = snapshot.goalSummary.streakBadges.filter((b) => b.unlocked);
  const badgeSummary =
    unlockedBadges.length > 0
      ? `Unlocked consecutive goal badges: ${unlockedBadges.map((b) => b.title).join(', ')}`
      : `Consecutive goal badges: 0/${snapshot.goalSummary.streakBadges.length} unlocked yet (next: ${snapshot.goalSummary.streakBadges[0]?.title || 'Target Met'})`;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(sanitizePdfText(badgeSummary), marginX, cursorY);
  cursorY += 22;

  // --- 3. Quiz Trends ---
  const deltaText =
    snapshot.pyqSummary.latestVsPreviousDelta !== null
      ? `Latest vs. previous attempt: ${snapshot.pyqSummary.latestVsPreviousDelta >= 0 ? '+' : ''}${snapshot.pyqSummary.latestVsPreviousDelta}%`
      : 'Complete 2+ quizzes to track attempt-over-attempt delta';
  drawSectionHeading('Quiz Score Trends', deltaText);

  if (snapshot.quizTrendRows.length === 0) {
    ensureSpace(24);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'No evaluated quiz attempts recorded yet. Complete a practice or PYQ quiz to plot score trends.',
      marginX,
      cursorY,
    );
    cursorY += 22;
  } else {
    ensureSpace(24);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('#', marginX, cursorY);
    doc.text('Quiz Title', marginX + 24, cursorY);
    doc.text('Subject', marginX + 250, cursorY);
    doc.text('Accuracy', marginX + 370, cursorY);
    doc.text('Score Bar', marginX + 430, cursorY);
    cursorY += 12;

    snapshot.quizTrendRows.forEach((row) => {
      ensureSpace(20);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(51, 65, 85);
      doc.text(`#${row.index}`, marginX, cursorY);
      const shortTitle =
        row.title.length > 38 ? `${row.title.slice(0, 35)}...` : row.title;
      doc.text(sanitizePdfText(shortTitle), marginX + 24, cursorY);
      const shortSubj =
        row.subject.length > 20 ? `${row.subject.slice(0, 17)}...` : row.subject;
      doc.text(sanitizePdfText(shortSubj), marginX + 250, cursorY);
      doc.setFont('helvetica', 'bold');
      doc.text(
        `${row.scorePercent}% (${row.correctCount}/${row.totalQuestions})`,
        marginX + 370,
        cursorY,
      );

      // Mini inline progress bar
      const barX = marginX + 438;
      const barW = contentWidth - 438;
      doc.setFillColor(226, 232, 240);
      doc.roundedRect(barX, cursorY - 7, barW, 7, 2, 2, 'F');
      if (row.scorePercent >= 75) {
        doc.setFillColor(22, 163, 74);
      } else if (row.scorePercent >= 50) {
        doc.setFillColor(217, 119, 6);
      } else {
        doc.setFillColor(220, 38, 38);
      }
      doc.roundedRect(
        barX,
        cursorY - 7,
        Math.max(2, (barW * Math.min(100, Math.max(0, row.scorePercent))) / 100),
        7,
        2,
        2,
        'F',
      );
      cursorY += 16;
    });
    cursorY += 10;
  }

  // --- 4. Subject-Wise Performance ---
  if (snapshot.subjectPerformance.length > 0) {
    drawSectionHeading(
      'Subject-Wise Performance',
      'Syllabus topic mastery, average quiz accuracy, and study hours logged per subject',
    );
    ensureSpace(22);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Subject', marginX, cursorY);
    doc.text('Topics Done', marginX + 225, cursorY);
    doc.text('Syllabus %', marginX + 315, cursorY);
    doc.text('Quiz Avg', marginX + 390, cursorY);
    doc.text('Logged Hours', marginX + 455, cursorY);
    cursorY += 12;

    snapshot.subjectPerformance.forEach((subj) => {
      ensureSpace(18);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      const subjLabel =
        subj.subjectName.length > 36
          ? `${subj.subjectName.slice(0, 33)}...`
          : subj.subjectName;
      doc.text(sanitizePdfText(subjLabel), marginX, cursorY);
      doc.text(`${subj.completedTopics}/${subj.totalTopics}`, marginX + 225, cursorY);
      doc.text(`${subj.topicCompletionPercent}%`, marginX + 315, cursorY);
      doc.text(
        subj.avgQuizScore !== null ? `${subj.avgQuizScore}%` : '--',
        marginX + 390,
        cursorY,
      );
      doc.text(`${subj.studyHoursCompleted.toFixed(1)}h`, marginX + 455, cursorY);
      cursorY += 15;
    });
    cursorY += 10;
  }

  // --- 5. Improvement Areas & Chapter-Level Weak Topics ---
  drawSectionHeading(
    'Improvement Areas & Recommended Focus',
    'Prioritized chapters below 70% accuracy and data-grounded academic observations',
  );

  if (snapshot.insights.length > 0) {
    snapshot.insights.forEach((ins) => {
      const wrapped = doc.splitTextToSize(
        sanitizePdfText(`- ${ins.title}: ${ins.detail}`),
        contentWidth,
      ) as string[];
      ensureSpace(wrapped.length * 12 + 6);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(51, 65, 85);
      doc.text(wrapped, marginX, cursorY);
      cursorY += wrapped.length * 12 + 4;
    });
    cursorY += 6;
  }

  const weakChapters = snapshot.improvementAreas.filter((ch) => ch.isWeak);
  const targetRows =
    weakChapters.length > 0 ? weakChapters : snapshot.improvementAreas.slice(0, 5);

  if (targetRows.length === 0 && snapshot.insights.length === 0) {
    ensureSpace(22);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'No weak chapters detected yet. Complete quizzes and syllabus tasks to surface targeted improvement areas.',
      marginX,
      cursorY,
    );
    cursorY += 20;
  } else if (targetRows.length > 0) {
    ensureSpace(22);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Chapter / Topic', marginX, cursorY);
    doc.text('Subject', marginX + 200, cursorY);
    doc.text('Exam', marginX + 320, cursorY);
    doc.text('Accuracy', marginX + 405, cursorY);
    doc.text('Status', marginX + 460, cursorY);
    cursorY += 12;

    targetRows.forEach((ch) => {
      ensureSpace(18);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      const topicStr =
        ch.topicName.length > 32 ? `${ch.topicName.slice(0, 29)}...` : ch.topicName;
      const subjStr =
        ch.subjectName.length > 18
          ? `${ch.subjectName.slice(0, 15)}...`
          : ch.subjectName;
      const examStr =
        ch.examName.length > 14 ? `${ch.examName.slice(0, 11)}...` : ch.examName;
      doc.text(sanitizePdfText(topicStr), marginX, cursorY);
      doc.text(sanitizePdfText(subjStr), marginX + 200, cursorY);
      doc.text(sanitizePdfText(examStr), marginX + 320, cursorY);
      doc.text(`${ch.accuracyPercent}% (${ch.correct}/${ch.attempted})`, marginX + 405, cursorY);
      if (ch.isWeak) {
        doc.setTextColor(217, 119, 6);
        doc.text('Needs Revision', marginX + 460, cursorY);
      } else {
        doc.setTextColor(22, 163, 74);
        doc.text('On Track', marginX + 460, cursorY);
      }
      cursorY += 15;
    });
    cursorY += 8;
  }

  if (snapshot.aiCoach?.coachSummary) {
    const coachLines = doc.splitTextToSize(
      sanitizePdfText(`AI Coach Summary: ${snapshot.aiCoach.coachSummary}`),
      contentWidth,
    ) as string[];
    ensureSpace(coachLines.length * 12 + 16);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(coachLines, marginX, cursorY);
    cursorY += coachLines.length * 12 + 8;
  }

  // --- Footer on every page ---
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.5);
    doc.line(marginX, pageHeight - 32, marginX + contentWidth, pageHeight - 32);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      sanitizePdfText(`SynaptiCore Academic Performance Report | ${snapshot.generatedDateIso}`),
      marginX,
      pageHeight - 19,
    );
    doc.text(
      `Page ${p} of ${totalPages}`,
      marginX + contentWidth - 48,
      pageHeight - 19,
    );
  }

  const fileName = `SynaptiCore_Performance_Report_${snapshot.generatedDateIso}.pdf`;
  return { doc, snapshot, fileName };
}

export function downloadAcademicSummaryPdf(input: AcademicReportInput): string {
  const { doc, fileName } = createAcademicSummaryPdfDocument(input);
  const blob = doc.output('blob');
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return fileName;
}
