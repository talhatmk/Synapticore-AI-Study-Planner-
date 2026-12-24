import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileUp,
  Flag,
  HardDrive,
  HelpCircle,
  MessageCircleQuestion,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  WifiOff,
  XCircle,
} from 'lucide-react';
import {
  useStudy,
  type PyqAiRecommendationsResponse,
} from '../context/StudyContext';
import { CURATED_PYQ_BANK, PYQ_EXAM_CATALOG } from '../data/pyqBank';
import type { Quiz, QuizAttempt, QuizDifficulty } from '../types/study';
import {
  buildRetryIncorrectQuiz,
  formatQuestionOriginLabel,
  selectPyqQuestions,
} from '../utils/pyq';
import {
  evaluateQuizAttempt,
  formatDurationSeconds,
  getPerformanceVerdict,
} from '../utils/quizEval';

interface PyqQuizViewProps {
  pendingLaunchQuiz: Quiz | null;
  onClearPendingQuiz: () => void;
  onGoToHistory: () => void;
}

const QUESTION_COUNTS = [10, 20, 30, 50] as const;
const AVAILABLE_YEARS = [2024, 2023, 2022, 2021, 2020, 2019] as const;

export const PyqQuizView: React.FC<PyqQuizViewProps> = ({
  pendingLaunchQuiz,
  onClearPendingQuiz,
  onGoToHistory,
}) => {
  const {
    profile,
    pyqSources,
    pyqQuestions,
    quizzes,
    generatePyqQuizSession,
    saveQuizSession,
    saveQuizAttempt,
    uploadPyqPdf,
    deletePyqSource,
    fetchPyqAiRecommendations,
    openDoubtDrawer,
    isOnline,
    cachedQuizIds,
    cacheQuizOffline,
    removeQuizOffline,
  } = useStudy();

  const [stage, setStage] = useState<'config' | 'taking' | 'result'>('config');
  const [cachingQuizId, setCachingQuizId] = useState<string | null>(null);

  // --- Stage 1: Configuration state ---
  const [selectedExam, setSelectedExam] = useState<string>('KCET');
  const [customExam, setCustomExam] = useState<string>('');
  const [selectedSubject, setSelectedSubject] = useState<string>('Mathematics');
  const [customSubject, setCustomSubject] = useState<string>('');
  const [selectedTopic, setSelectedTopic] = useState<string>('Calculus');
  const [selectedYears, setSelectedYears] = useState<number[]>([]);
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [difficulty, setDifficulty] = useState<QuizDifficulty>('mixed');
  const [timeLimitMinutes, setTimeLimitMinutes] = useState<number>(30);
  const [negativeMarkingEnabled, setNegativeMarkingEnabled] = useState<boolean>(false);
  const [supplementWithAi, setSupplementWithAi] = useState<boolean>(true);
  const [generating, setGenerating] = useState<boolean>(false);
  const [generatingElapsed, setGeneratingElapsed] = useState<number>(0);
  const [genError, setGenError] = useState<string | null>(null);

  // --- PDF Upload panel state ---
  const [uploadPanelOpen, setUploadPanelOpen] = useState<boolean>(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadExam, setUploadExam] = useState<string>('KCET');
  const [uploadSubject, setUploadSubject] = useState<string>('Mathematics');
  const [uploadTopic, setUploadTopic] = useState<string>('');
  const [uploadYear, setUploadYear] = useState<string>('');
  const [uploadingPdf, setUploadingPdf] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccessMsg, setUploadSuccessMsg] = useState<string | null>(null);

  // --- Stage 2: Active Quiz Runner state ---
  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [currentIdx, setCurrentIdx] = useState<number>(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number | null>>({});
  const [markedForReview, setMarkedForReview] = useState<Record<string, boolean>>({});
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState<boolean>(false);

  // --- Stage 3: Results & AI Recommendations state ---
  const [completedAttempt, setCompletedAttempt] = useState<QuizAttempt | null>(null);
  const [reviewFilter, setReviewFilter] = useState<'all' | 'incorrect' | 'marked'>('all');
  const [aiRecLoading, setAiRecLoading] = useState<boolean>(false);
  const [aiRecError, setAiRecError] = useState<string | null>(null);
  const [aiRecs, setAiRecs] = useState<PyqAiRecommendationsResponse | null>(null);

  const effectiveExam =
    selectedExam === 'OTHER' ? customExam.trim() || 'Competitive Exam' : selectedExam;

  const examCatalogEntry = useMemo(
    () => PYQ_EXAM_CATALOG.find((e) => e.examName === selectedExam),
    [selectedExam],
  );

  const marksPerCorrect = examCatalogEntry?.defaultMarks ?? 1;
  const effectiveNegPenalty =
    examCatalogEntry && examCatalogEntry.defaultNegativeMarks > 0
      ? examCatalogEntry.defaultNegativeMarks
      : marksPerCorrect >= 4
        ? 1
        : 0.25;

  useEffect(() => {
    setNegativeMarkingEnabled((examCatalogEntry?.defaultNegativeMarks ?? 0) > 0);
  }, [examCatalogEntry]);

  // Subject options derived from catalog + user uploaded PYQs
  const subjectOptions = useMemo(() => {
    const base = examCatalogEntry ? Object.keys(examCatalogEntry.subjects) : [];
    const uploaded = pyqQuestions
      .filter((q) => q.examName.toLowerCase() === effectiveExam.toLowerCase())
      .map((q) => q.subjectName);
    return Array.from(new Set([...base, ...uploaded]));
  }, [examCatalogEntry, pyqQuestions, effectiveExam]);

  const effectiveSubject =
    selectedSubject === 'OTHER'
      ? customSubject.trim() || 'General'
      : selectedSubject;

  // Topic options derived from catalog + user uploaded PYQs
  const topicOptions = useMemo(() => {
    const catalogTopics = examCatalogEntry?.subjects[effectiveSubject] || [];
    const uploadedTopics = pyqQuestions
      .filter(
        (q) =>
          q.examName.toLowerCase() === effectiveExam.toLowerCase() &&
          q.subjectName.toLowerCase() === effectiveSubject.toLowerCase(),
      )
      .map((q) => q.topicName);
    return Array.from(new Set([...catalogTopics, ...uploadedTopics]));
  }, [examCatalogEntry, effectiveExam, effectiveSubject, pyqQuestions]);

  // Keep subject/topic valid when exam changes
  useEffect(() => {
    if (selectedExam === 'OTHER') return;
    if (subjectOptions.length > 0 && !subjectOptions.includes(selectedSubject)) {
      setSelectedSubject(subjectOptions[0]);
      setSelectedTopic('ALL');
    }
  }, [selectedExam, subjectOptions, selectedSubject]);

  useEffect(() => {
    if (
      selectedTopic !== 'ALL' &&
      topicOptions.length > 0 &&
      !topicOptions.includes(selectedTopic)
    ) {
      setSelectedTopic('ALL');
    }
  }, [topicOptions, selectedTopic]);

  // Dynamic years list combining 2019..2024 and any custom uploaded years
  const yearOptions = useMemo(() => {
    const extraYears = pyqQuestions
      .map((q) => q.examYear)
      .filter((y): y is number => typeof y === 'number');
    return Array.from(new Set([...AVAILABLE_YEARS, ...extraYears])).sort((a, b) => b - a);
  }, [pyqQuestions]);

  // Live authentic match preview
  const liveSelectionPreview = useMemo(
    () =>
      selectPyqQuestions(pyqQuestions, CURATED_PYQ_BANK, {
        examName: effectiveExam,
        subjectName: effectiveSubject,
        topicName: selectedTopic,
        years: selectedYears,
        difficulty,
        questionCount,
      }),
    [
      pyqQuestions,
      effectiveExam,
      effectiveSubject,
      selectedTopic,
      selectedYears,
      difficulty,
      questionCount,
    ],
  );

  const savedPyqQuizzes = useMemo(
    () =>
      quizzes.filter(
        (q) => q.quizMode === 'pyq' || q.quizMode === 'retry_incorrect',
      ),
    [quizzes],
  );

  // Launch externally requested quiz (e.g. "Practice Incorrect Again" from HistoryView)
  useEffect(() => {
    if (pendingLaunchQuiz) {
      startQuizSession(pendingLaunchQuiz);
      onClearPendingQuiz();
    }
  }, [pendingLaunchQuiz, onClearPendingQuiz]);

  // Live elapsed timer during quiz generation
  useEffect(() => {
    if (!generating) {
      setGeneratingElapsed(0);
      return;
    }
    const timer = window.setInterval(() => {
      setGeneratingElapsed((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [generating]);

  // Quiz timer
  useEffect(() => {
    if (stage !== 'taking' || !activeQuiz) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [stage, activeQuiz]);

  const startQuizSession = (quiz: Quiz) => {
    setActiveQuiz(quiz);
    setCurrentIdx(0);
    setSelectedAnswers({});
    setMarkedForReview({});
    setElapsedSeconds(0);
    setConfirmSubmitOpen(false);
    setCompletedAttempt(null);
    setReviewFilter('all');
    setAiRecs(null);
    setAiRecError(null);
    setStage('taking');
  };

  const toggleYear = (yr: number) => {
    setSelectedYears((prev) =>
      prev.includes(yr) ? prev.filter((y) => y !== yr) : [...prev, yr].sort((a, b) => b - a),
    );
  };

  const handleStartQuiz = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setGenError(null);
    setGenerating(true);
    try {
      const quiz = await generatePyqQuizSession({
        examName: effectiveExam,
        subjectName: effectiveSubject,
        topicName: selectedTopic,
        years: selectedYears,
        difficulty,
        questionCount,
        timeLimitMinutes,
        supplementWithAi,
        negativeMarkingEnabled,
        negativeMarkPerWrong: negativeMarkingEnabled ? effectiveNegPenalty : 0,
      });
      startQuizSession(quiz);
    } catch (err) {
      setGenError(
        err instanceof Error ? err.message : 'Unable to prepare PYQ quiz. Please retry.',
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleUploadPyqPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError(null);
    setUploadSuccessMsg(null);
    if (!uploadFile) {
      setUploadError('Please choose a PDF file containing previous-year questions.');
      return;
    }
    const parsedYr = uploadYear.trim() ? Number(uploadYear.trim()) : null;
    if (
      uploadYear.trim() &&
      (!Number.isInteger(parsedYr) || (parsedYr as number) < 1980 || (parsedYr as number) > 2030)
    ) {
      setUploadError('Enter a valid 4-digit examination year (1980–2030) or leave it blank.');
      return;
    }

    setUploadingPdf(true);
    try {
      const { source, extractedCount } = await uploadPyqPdf({
        file: uploadFile,
        examName: uploadExam.trim() || effectiveExam,
        subjectName: uploadSubject.trim() || effectiveSubject,
        topicName: uploadTopic.trim() || undefined,
        examYear: parsedYr,
      });
      setUploadSuccessMsg(
        `Extracted ${extractedCount} authentic PYQ${extractedCount === 1 ? '' : 's'} from "${source.fileName || uploadFile.name}" into your personal question bank.`,
      );
      setUploadFile(null);
      setUploadTopic('');
      setUploadYear('');
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Failed to extract questions from PDF.',
      );
    } finally {
      setUploadingPdf(false);
    }
  };

  const handleSubmitQuiz = async () => {
    if (!activeQuiz) return;
    const markedIds = activeQuiz.questions
      .filter((q) => markedForReview[q.id])
      .map((q) => q.id);

    const attempt = evaluateQuizAttempt({
      attemptId: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      userId: profile?.uid || 'demo_student_01',
      quiz: activeQuiz,
      selectedAnswers,
      markedForReviewIds: markedIds,
      timeTakenSeconds: elapsedSeconds,
    });
    await saveQuizAttempt(attempt);
    setCompletedAttempt(attempt);
    setConfirmSubmitOpen(false);
    setStage('result');
  };

  const handlePracticeIncorrectAgain = async () => {
    if (!completedAttempt) return;
    const retryQuiz = buildRetryIncorrectQuiz(
      completedAttempt,
      profile?.uid || 'demo_student_01',
    );
    if (!retryQuiz) return;
    const saved = await saveQuizSession(retryQuiz);
    startQuizSession(saved);
  };

  const handleToggleQuizOffline = async (quiz: Quiz) => {
    setCachingQuizId(quiz.id);
    try {
      if (cachedQuizIds.includes(quiz.id)) {
        await removeQuizOffline(quiz.id);
      } else {
        await cacheQuizOffline(quiz);
      }
    } finally {
      setCachingQuizId(null);
    }
  };

  const handleFetchAiRecommendations = async () => {
    setAiRecLoading(true);
    setAiRecError(null);
    try {
      const data = await fetchPyqAiRecommendations();
      setAiRecs(data);
    } catch (err) {
      setAiRecError(
        err instanceof Error ? err.message : 'Failed to load AI weak-topic recommendations.',
      );
    } finally {
      setAiRecLoading(false);
    }
  };

  const handleLaunchRecommendedSet = async (rec: {
    examName: string;
    subjectName: string;
    topicName: string;
    targetQuestionCount: number;
  }) => {
    setSelectedExam(
      PYQ_EXAM_CATALOG.some((e) => e.examName === rec.examName) ? rec.examName : 'OTHER',
    );
    if (!PYQ_EXAM_CATALOG.some((e) => e.examName === rec.examName)) {
      setCustomExam(rec.examName);
    }
    setSelectedSubject(rec.subjectName);
    setSelectedTopic(rec.topicName || 'ALL');
    setSelectedYears([]);
    const allowedCount =
      rec.targetQuestionCount >= 30
        ? 30
        : rec.targetQuestionCount >= 20
          ? 20
          : 10;
    setQuestionCount(allowedCount);
    setStage('config');
  };

  // --- STAGE 1: CONFIGURATION & PYQ BANK ---
  if (stage === 'config') {
    const authMatched = liveSelectionPreview.authenticCount;
    const aiSupplement = supplementWithAi ? liveSelectionPreview.deficit : 0;

    return (
      <div className="space-y-6">
        {/* Header + Upload Toggle */}
        <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h2 className="font-editorial text-xl font-semibold text-slate-900 dark:text-white">
                Previous Year Question (PYQ) Quiz Generator
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Practice authentic past-paper questions tagged with their exact examination year, or upload your own PYQ PDFs.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setUploadPanelOpen((v) => !v)}
              className="px-4 py-2 text-sm font-medium rounded-xl border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-slate-950/60 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileUp className="w-4 h-4" />
              <span>{uploadPanelOpen ? 'Hide PDF Uploader' : 'Upload PYQ PDF'}</span>
            </button>
          </div>

          {!isOnline && (
            <div className="p-3.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/90 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                You are offline. Cached PYQ quiz sets and authentic questions stored locally remain ready to practice; AI question supplementation and new PDF extraction will resume once reconnected.
              </span>
            </div>
          )}

          {/* Collapsible PYQ PDF Uploader */}
          {uploadPanelOpen && (
            <form
              onSubmit={handleUploadPyqPdf}
              className="p-5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    Extract Questions from Your Own PYQ PDF
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Questions are extracted verbatim and tagged with the examination year only when explicitly printed in the PDF or entered below.
                  </p>
                </div>
              </div>

              {uploadError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-800 dark:text-red-200 flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{uploadError}</span>
                </div>
              )}

              {uploadSuccessMsg && (
                <div
                  role="status"
                  className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{uploadSuccessMsg}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="pyq-pdf-file"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    PYQ PDF Document
                  </label>
                  <input
                    id="pyq-pdf-file"
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                    className="w-full text-xs text-slate-700 dark:text-slate-300 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-indigo-600 file:text-white hover:file:bg-indigo-700 cursor-pointer"
                  />
                </div>
                <div>
                  <label
                    htmlFor="pyq-upload-exam"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Examination
                  </label>
                  <input
                    id="pyq-upload-exam"
                    type="text"
                    value={uploadExam}
                    onChange={(e) => setUploadExam(e.target.value)}
                    placeholder="e.g. KCET"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="pyq-upload-subject"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Subject
                  </label>
                  <input
                    id="pyq-upload-subject"
                    type="text"
                    value={uploadSubject}
                    onChange={(e) => setUploadSubject(e.target.value)}
                    placeholder="e.g. Mathematics"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="pyq-upload-year"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Exam Year (Optional)
                  </label>
                  <input
                    id="pyq-upload-year"
                    type="number"
                    min={1980}
                    max={2030}
                    value={uploadYear}
                    onChange={(e) => setUploadYear(e.target.value)}
                    placeholder="e.g. 2022"
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <input
                  type="text"
                  aria-label="Default chapter or topic"
                  value={uploadTopic}
                  onChange={(e) => setUploadTopic(e.target.value)}
                  placeholder="Optional default chapter/topic (e.g. Calculus)"
                  className="sm:max-w-xs w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={uploadingPdf || !isOnline}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap self-start sm:self-auto"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  <span>
                    {!isOnline
                      ? 'Offline (Upload Disabled)'
                      : uploadingPdf
                        ? 'Extracting PYQs from PDF...'
                        : 'Extract & Save PYQs'}
                  </span>
                </button>
              </div>
            </form>
          )}

          {/* Quiz Configuration Form */}
          <form onSubmit={handleStartQuiz} className="space-y-5">
            {genError && (
              <div
                role="alert"
                className="p-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-sm text-red-800 dark:text-red-200"
              >
                <span className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{genError}</span>
                </span>
                <button
                  type="button"
                  onClick={() => handleStartQuiz()}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-red-700 text-white hover:bg-red-800 inline-flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="pyq-exam"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Examination
                </label>
                <select
                  id="pyq-exam"
                  value={selectedExam}
                  onChange={(e) => setSelectedExam(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {PYQ_EXAM_CATALOG.map((ex) => (
                    <option key={ex.examName} value={ex.examName}>
                      {ex.examName} — {ex.fullName}
                    </option>
                  ))}
                  <option value="OTHER">Other Competitive / University Exam</option>
                </select>
                {selectedExam === 'OTHER' && (
                  <input
                    type="text"
                    aria-label="Custom examination name"
                    value={customExam}
                    onChange={(e) => setCustomExam(e.target.value)}
                    placeholder="Enter examination name"
                    className="mt-2 w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                )}
              </div>

              <div>
                <label
                  htmlFor="pyq-subject"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Subject
                </label>
                <select
                  id="pyq-subject"
                  value={selectedSubject}
                  onChange={(e) => setSelectedSubject(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {subjectOptions.map((sub) => (
                    <option key={sub} value={sub}>
                      {sub}
                    </option>
                  ))}
                  <option value="OTHER">Other Subject</option>
                </select>
                {selectedSubject === 'OTHER' && (
                  <input
                    type="text"
                    aria-label="Custom subject name"
                    value={customSubject}
                    onChange={(e) => setCustomSubject(e.target.value)}
                    placeholder="Enter subject name"
                    className="mt-2 w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                )}
              </div>

              <div>
                <label
                  htmlFor="pyq-topic"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Chapter / Topic
                </label>
                <select
                  id="pyq-topic"
                  value={selectedTopic}
                  onChange={(e) => setSelectedTopic(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="ALL">All Topics (Entire Subject)</option>
                  {topicOptions.map((tp) => (
                    <option key={tp} value={tp}>
                      {tp}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Multi-Year Selection */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Examination Years (Single or Multi-Year)
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {selectedYears.length === 0
                    ? 'All available years'
                    : `${selectedYears.length} year${selectedYears.length === 1 ? '' : 's'} selected`}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedYears([])}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                    selectedYears.length === 0
                      ? 'border-indigo-600 bg-indigo-600 text-white'
                      : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  All Years
                </button>
                {yearOptions.map((yr) => {
                  const active = selectedYears.includes(yr);
                  return (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => toggleYear(yr)}
                      aria-pressed={active}
                      className={`px-3 py-1.5 text-xs font-mono font-semibold tabular-nums rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                          : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {yr}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="pyq-count"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Number of Questions
                </label>
                <select
                  id="pyq-count"
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Number(e.target.value))}
                  className="w-full px-3 py-2.5 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {QUESTION_COUNTS.map((cnt) => (
                    <option key={cnt} value={cnt}>
                      {cnt} Questions
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="pyq-difficulty"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Difficulty Level
                </label>
                <select
                  id="pyq-difficulty"
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as QuizDifficulty)}
                  className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="mixed">Mixed (Exam Realistic)</option>
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="pyq-timer"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Time Limit
                </label>
                <select
                  id="pyq-timer"
                  value={timeLimitMinutes}
                  onChange={(e) => setTimeLimitMinutes(Number(e.target.value))}
                  className="w-full px-3 py-2.5 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value={0}>Untimed Practice</option>
                  <option value={15}>15 Minutes</option>
                  <option value={30}>30 Minutes</option>
                  <option value={45}>45 Minutes</option>
                  <option value={60}>60 Minutes</option>
                </select>
              </div>
            </div>

            {/* Authenticity Preview & AI Supplementation Option */}
            <div className="p-4 rounded-xl bg-slate-50/90 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  Verified PYQ Bank Match:{' '}
                  <strong className="font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                    {authMatched}
                  </strong>{' '}
                  authentic past-paper question{authMatched === 1 ? '' : 's'} available
                  {aiSupplement > 0
                    ? ` + ${aiSupplement} labeled AI-Generated Practice Question${aiSupplement === 1 ? '' : 's'}`
                    : ''}
                </span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Total planned: {authMatched + aiSupplement} / {questionCount}
                </span>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={supplementWithAi}
                  onChange={(e) => setSupplementWithAi(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500"
                />
                <span>
                  When fewer than {questionCount} authentic PYQs match your filters, generate supplemental questions clearly labeled{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    AI-Generated Practice Question
                  </strong>{' '}
                  (examination years are never invented).
                </span>
              </label>

              <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={negativeMarkingEnabled}
                    onChange={(e) => setNegativeMarkingEnabled(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>
                    Apply competitive negative marking for wrong answers (unanswered questions remain 0)
                  </span>
                </label>
                <span className="font-mono text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200 shrink-0">
                  Scoring: +{marksPerCorrect} / {negativeMarkingEnabled ? `−${effectiveNegPenalty}` : '0'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Every authentic question displays its original examination &amp; year alongside the prompt.
              </p>
              <button
                type="submit"
                disabled={generating}
                className="px-5 py-2.5 text-sm font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60 transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shadow-xs shadow-indigo-600/20"
              >
                <Play className="w-4 h-4" />
                <span>
                  {generating
                    ? `Preparing PYQ Quiz${generatingElapsed > 0 ? ` (${generatingElapsed}s)` : ''}...`
                    : 'Start Quiz'}
                </span>
              </button>
            </div>
          </form>
        </section>

        {/* Student Uploaded PYQ PDFs */}
        {pyqSources.length > 0 && (
          <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                My Uploaded PYQ Papers
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Prioritized automatically whenever your quiz filter matches their exam, subject, and year
              </p>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {pyqSources.map((src) => (
                <div
                  key={src.id}
                  className="py-3 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {src.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                      {src.examName} · {src.subjectName}
                      {src.examYear ? ` · ${src.examYear}` : ' · Year not specified'} ·{' '}
                      {src.questionCount} extracted MCQs
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => deletePyqSource(src)}
                    aria-label={`Delete uploaded PYQ paper ${src.title}`}
                    className="p-2 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Saved PYQ Quizzes */}
        {savedPyqQuizzes.length > 0 && (
          <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Recent PYQ &amp; Retry Quiz Sets
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Pin any PYQ set offline in IndexedDB so you can launch and submit attempts without internet access
                </p>
              </div>
              {cachedQuizIds.length > 0 && (
                <span className="font-mono text-xs tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                  {cachedQuizIds.length} cached offline
                </span>
              )}
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {savedPyqQuizzes.slice(0, 8).map((q) => {
                const isCached = cachedQuizIds.includes(q.id);
                const isBusy = cachingQuizId === q.id;
                return (
                  <div
                    key={q.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {q.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                        {q.examName || 'PYQ'} · {q.subjectName || 'General'} · {q.questionCount} Qs
                        {typeof q.authenticCount === 'number'
                          ? ` · ${q.authenticCount} authentic${q.aiPracticeCount ? ` + ${q.aiPracticeCount} AI practice` : ''}`
                          : ''}
                        {isCached && (
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                            {' '}
                            · Saved Offline
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggleQuizOffline(q)}
                        disabled={isBusy}
                        aria-pressed={isCached}
                        className={`px-3 py-2 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                          isCached
                            ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/50'
                            : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {isCached ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <HardDrive className="w-3.5 h-3.5" />
                        )}
                        <span>{isCached ? 'Saved Offline' : 'Save Offline'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => startQuizSession(q)}
                        className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-indigo-600 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 cursor-pointer whitespace-nowrap"
                      >
                        Resume / Practice
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    );
  }

  // --- STAGE 2: INTERACTIVE QUIZ RUNNER ---
  if (stage === 'taking' && activeQuiz) {
    const questions = activeQuiz.questions;
    const currentQ = questions[currentIdx];
    const originLabel =
      currentQ.originLabel ||
      formatQuestionOriginLabel({
        isAuthenticPyq: currentQ.isAuthenticPyq,
        examName: currentQ.examName || activeQuiz.examName,
        examYear: currentQ.examYear,
      });

    const answeredCount = questions.filter(
      (q) => selectedAnswers[q.id] !== undefined && selectedAnswers[q.id] !== null,
    ).length;
    const markedCount = questions.filter((q) => markedForReview[q.id]).length;
    const unansweredCount = questions.length - answeredCount;
    const isCurrentMarked = Boolean(markedForReview[currentQ.id]);
    const progressPct = Math.round(((currentIdx + 1) / questions.length) * 100);

    return (
      <div className="space-y-6">
        {/* Quiz Header Bar */}
        <section className="editorial-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {activeQuiz.examName || 'PYQ'} · {activeQuiz.subjectName || 'General'} ·{' '}
              {activeQuiz.difficulty} ·{' '}
              <span className="font-mono tabular-nums">
                +{currentQ.marks || 1} /{' '}
                {activeQuiz.negativeMarkingEnabled && activeQuiz.negativeMarkPerWrong
                  ? `−${activeQuiz.negativeMarkPerWrong}`
                  : '0'}
              </span>
            </p>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white truncate">
              {activeQuiz.title}
            </h2>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="flex items-center gap-1.5 font-mono text-sm tabular-nums text-slate-700 dark:text-slate-200">
              <Clock className="w-4 h-4 text-slate-400" />
              <span>{formatDurationSeconds(elapsedSeconds)}</span>
              {activeQuiz.timeLimitMinutes ? (
                <span className="text-xs text-slate-400">
                  / {activeQuiz.timeLimitMinutes}:00
                </span>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => setConfirmSubmitOpen(true)}
              className="px-4 py-2 text-sm font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer whitespace-nowrap"
            >
              Submit Quiz
            </button>
          </div>
        </section>

        {/* Progress Bar & Counters */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            <span>
              Question {currentIdx + 1} of {questions.length}
            </span>
            <span>
              {answeredCount} answered · {unansweredCount} remaining · {markedCount} marked for review
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-indigo-600 transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Question Card */}
          <section className="lg:col-span-8 editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/70 dark:border-slate-800">
              <div className="space-y-0.5">
                <p
                  data-testid="pyq-question-origin"
                  className={`font-display text-sm font-bold ${
                    currentQ.isAuthenticPyq === false
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-indigo-700 dark:text-indigo-300'
                  }`}
                >
                  Question {currentIdx + 1}: {originLabel}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {currentQ.topicName || currentQ.relatedTopic || 'Core Topic'} ·{' '}
                  <span className="capitalize">{currentQ.difficulty}</span> ·{' '}
                  <span className="font-mono tabular-nums">
                    {currentQ.marks || 1} mark{(currentQ.marks || 1) === 1 ? '' : 's'}
                  </span>
                </p>
              </div>

              <button
                type="button"
                onClick={() =>
                  setMarkedForReview((prev) => ({
                    ...prev,
                    [currentQ.id]: !prev[currentQ.id],
                  }))
                }
                aria-pressed={isCurrentMarked}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  isCurrentMarked
                    ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                    : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Flag className="w-3.5 h-3.5" />
                <span>{isCurrentMarked ? 'Marked for Review' : 'Mark for Review'}</span>
              </button>
            </div>

            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white leading-relaxed">
              {currentQ.questionText}
            </h3>

            <div className="space-y-2.5" role="radiogroup" aria-label="Answer options">
              {currentQ.options.map((opt, idx) => {
                const isSelected = selectedAnswers[currentQ.id] === idx;
                const letter = ['A', 'B', 'C', 'D'][idx];
                return (
                  <button
                    key={idx}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() =>
                      setSelectedAnswers((prev) => ({ ...prev, [currentQ.id]: idx }))
                    }
                    className={`w-full text-left p-4 rounded-xl border transition-colors flex items-start gap-3 cursor-pointer ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50/80 dark:bg-indigo-950/50 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-md font-mono text-xs font-semibold flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {letter}
                    </span>
                    <span className="text-sm leading-relaxed">{opt}</span>
                  </button>
                );
              })}
            </div>

            {currentQ.sourceLabel && (
              <p className="text-xs text-slate-400 dark:text-slate-500">
                Source: {currentQ.sourceLabel}
              </p>
            )}

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                disabled={currentIdx === 0}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Previous</span>
              </button>

              <div className="flex items-center gap-2">
                {selectedAnswers[currentQ.id] !== undefined &&
                  selectedAnswers[currentQ.id] !== null && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedAnswers((prev) => ({ ...prev, [currentQ.id]: null }))
                      }
                      className="px-3 py-2 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer whitespace-nowrap"
                    >
                      Clear Response
                    </button>
                  )}

                {currentIdx < questions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() =>
                      setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))
                    }
                    className="px-4 py-2 text-sm font-semibold rounded-lg bg-slate-900 dark:bg-indigo-600 text-white hover:bg-slate-800 dark:hover:bg-indigo-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmSubmitOpen(true)}
                    className="px-4 py-2 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer whitespace-nowrap"
                  >
                    Review &amp; Submit
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Question Navigation Panel */}
          <aside className="lg:col-span-4 editorial-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4 h-fit">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Question Navigation Panel
              </h3>
              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {answeredCount}/{questions.length}
              </span>
            </div>

            <div className="grid grid-cols-5 gap-2 max-h-80 overflow-y-auto pr-0.5">
              {questions.map((q, idx) => {
                const isAnswered =
                  selectedAnswers[q.id] !== undefined && selectedAnswers[q.id] !== null;
                const isMarked = Boolean(markedForReview[q.id]);
                const isCurrent = idx === currentIdx;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIdx(idx)}
                    aria-label={`Jump to question ${idx + 1}${isMarked ? ' (marked for review)' : ''}`}
                    className={`relative h-9 rounded-lg font-mono text-xs font-semibold tabular-nums border transition-colors cursor-pointer ${
                      isCurrent
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : isMarked
                          ? 'border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                          : isAnswered
                            ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {idx + 1}
                    {isMarked && !isCurrent && (
                      <Flag
                        className="w-2.5 h-2.5 absolute top-1 right-1 text-amber-600 dark:text-amber-400"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 grid grid-cols-2 gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-indigo-600" />
                Current
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500/80" />
                Answered
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-500/80" />
                Marked Review
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 dark:bg-slate-700" />
                Unanswered
              </span>
            </div>

            <button
              type="button"
              onClick={() => setStage('config')}
              className="w-full py-2 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              Exit Quiz Session
            </button>
          </aside>
        </div>

        {/* Submission Confirmation Modal */}
        {confirmSubmitOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pyq-confirm-submit-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-4"
          >
            <div className="w-full max-w-md editorial-surface p-6 shadow-xl space-y-4">
              <h3
                id="pyq-confirm-submit-title"
                className="font-display text-lg font-bold text-slate-900 dark:text-white"
              >
                Submit PYQ Quiz?
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Review your session status before final evaluation:
              </p>
              <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 font-mono text-xs tabular-nums">
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Answered</p>
                  <p className="text-base font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {answeredCount}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Unanswered</p>
                  <p className="text-base font-bold text-slate-800 dark:text-slate-200 mt-0.5">
                    {unansweredCount}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Marked</p>
                  <p className="text-base font-bold text-amber-600 dark:text-amber-400 mt-0.5">
                    {markedCount}
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                Time elapsed: {formatDurationSeconds(elapsedSeconds)}
              </p>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmSubmitOpen(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer whitespace-nowrap"
                >
                  Continue Quiz
                </button>
                <button
                  type="button"
                  onClick={handleSubmitQuiz}
                  className="px-4 py-2 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer whitespace-nowrap"
                >
                  Confirm &amp; Submit
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // --- STAGE 3: QUIZ RESULTS, DETAILED REVIEW & AI RECOMMENDATIONS ---
  if (stage === 'result' && completedAttempt) {
    const verdict = getPerformanceVerdict(completedAttempt.scorePercent);
    const hasMissed =
      completedAttempt.incorrectCount + completedAttempt.unansweredCount > 0;
    const marksObtained =
      completedAttempt.marksScored ?? completedAttempt.correctCount;
    const totalMarks =
      completedAttempt.totalMarks ?? completedAttempt.totalQuestions;

    return (
      <div className="space-y-6">
        <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {completedAttempt.examName || 'PYQ Assessment'} ·{' '}
                {completedAttempt.subjectName || 'General'} · Overall Performance:{' '}
                <strong className="text-slate-900 dark:text-white">{verdict}</strong>
              </p>
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                {completedAttempt.quizTitle}
              </h2>
            </div>

            <div className="flex flex-wrap gap-2.5 shrink-0">
              {hasMissed && (
                <button
                  type="button"
                  onClick={handlePracticeIncorrectAgain}
                  className="px-3.5 py-2 text-sm font-semibold rounded-xl border border-amber-500/80 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Practice Incorrect Questions Again</span>
                </button>
              )}
              <button
                type="button"
                onClick={onGoToHistory}
                className="px-3.5 py-2 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                View Quiz History
              </button>
              <button
                type="button"
                onClick={() => setStage('config')}
                className="px-4 py-2 text-sm font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer whitespace-nowrap"
              >
                New PYQ Quiz
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Total Questions</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {completedAttempt.totalQuestions}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Correct</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {completedAttempt.correctCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Incorrect</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-red-600 dark:text-red-400">
                {completedAttempt.incorrectCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Unanswered</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-slate-700 dark:text-slate-300">
                {completedAttempt.unansweredCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Total Marks</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {marksObtained}/{totalMarks}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Accuracy</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
                {completedAttempt.scorePercent}%
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Time Taken</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {formatDurationSeconds(completedAttempt.timeTakenSeconds)}
              </p>
            </div>
          </div>
        </section>

        {/* On-Demand AI Weak-Topic & Revision Recommendations */}
        <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                AI Weak-Topic &amp; PYQ Study Recommendations
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Identifies weak chapters, revision priorities, and targeted PYQ drills from your attempt history
              </p>
            </div>
            <button
              type="button"
              onClick={handleFetchAiRecommendations}
              disabled={aiRecLoading || !isOnline}
              className="px-4 py-2 text-sm font-medium rounded-xl border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-slate-950/60 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className={`w-4 h-4 ${aiRecLoading ? 'animate-pulse' : ''}`} />
              <span>
                {!isOnline
                  ? 'AI Analysis Requires Internet'
                  : aiRecLoading
                    ? 'Analyzing Weak Topics...'
                    : 'Get AI Recommendations'}
              </span>
            </button>
          </div>

          {aiRecError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 flex items-center justify-between gap-3 text-xs text-red-800 dark:text-red-200"
            >
              <span>{aiRecError}</span>
              <button
                type="button"
                onClick={handleFetchAiRecommendations}
                className="font-semibold underline cursor-pointer shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {aiRecs && (
            <div className="space-y-4 pt-3 border-t border-slate-200/80 dark:border-slate-800">
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {aiRecs.coachSummary}
              </p>

              {(aiRecs.weakTopics.length > 0 || aiRecs.revisionTopics.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 space-y-1">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      Weak Chapters Detected
                    </p>
                    <p className="text-slate-600 dark:text-slate-400">
                      {aiRecs.weakTopics.join(' · ') || 'No weak chapters flagged'}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 space-y-1">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      Priority Revision Topics
                    </p>
                    <p className="text-slate-600 dark:text-slate-400">
                      {aiRecs.revisionTopics.join(' · ') || 'Continue mixed timed drills'}
                    </p>
                  </div>
                </div>
              )}

              {aiRecs.recommendedPracticeSets.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {aiRecs.recommendedPracticeSets.map((set, idx) => (
                    <div
                      key={idx}
                      className="p-4 rounded-xl bg-slate-50/90 dark:bg-slate-800/40 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                          {set.examName} · {set.subjectName} — {set.topicName}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          {set.reason}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleLaunchRecommendedSet(set)}
                        className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 self-start cursor-pointer"
                      >
                        <span>Configure {set.targetQuestionCount}-Q Drill</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Detailed Answer Review */}
        {(() => {
          const markedSet = new Set(completedAttempt.markedForReviewIds || []);
          const allIndexed = completedAttempt.answers.map((ans, idx) => ({ ans, idx }));
          const incorrectItems = allIndexed.filter(({ ans }) => !ans.isCorrect);
          const markedItems = allIndexed.filter(({ ans }) => markedSet.has(ans.questionId));
          const filteredItems =
            reviewFilter === 'incorrect'
              ? incorrectItems
              : reviewFilter === 'marked'
                ? markedItems
                : allIndexed;

          return (
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Detailed Answer Review &amp; Provenance
                </h3>
                <div
                  role="tablist"
                  aria-label="Filter answer review"
                  className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 self-start sm:self-auto"
                >
                  {(
                    [
                      { id: 'all', label: 'All', count: allIndexed.length },
                      { id: 'incorrect', label: 'Incorrect & Missed', count: incorrectItems.length },
                      { id: 'marked', label: 'Marked', count: markedItems.length },
                    ] as const
                  ).map((tab) => {
                    const active = reviewFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setReviewFilter(tab.id)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap font-mono tabular-nums ${
                          active
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {tab.label} ({tab.count})
                      </button>
                    );
                  })}
                </div>
              </div>

              {filteredItems.length === 0 ? (
                <div className="editorial-surface p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  {reviewFilter === 'incorrect'
                    ? 'Every question in this quiz was answered correctly.'
                    : 'No questions were marked for review during this session.'}
                </div>
              ) : (
                filteredItems.map(({ ans, idx }) => {
                  const origin =
                    ans.originLabel ||
                    formatQuestionOriginLabel({
                      isAuthenticPyq: ans.isAuthenticPyq,
                      examName: ans.examName || completedAttempt.examName,
                      examYear: ans.examYear,
                    });
                  const wasMarked = markedSet.has(ans.questionId);
                  return (
                    <article
                      key={ans.questionId}
                      className="editorial-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <p
                            className={`text-xs font-semibold flex flex-wrap items-center gap-2 ${
                              ans.isAuthenticPyq === false
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-indigo-700 dark:text-indigo-300'
                            }`}
                          >
                            <span>
                              Question {idx + 1}: {origin}
                              {ans.topicName || ans.relatedTopic
                                ? ` · ${ans.topicName || ans.relatedTopic}`
                                : ''}
                            </span>
                            {wasMarked && (
                              <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                                <Flag className="w-3 h-3" />
                                Marked
                              </span>
                            )}
                          </p>
                          <p className="text-sm font-semibold text-slate-900 dark:text-white">
                            {ans.questionText}
                          </p>
                        </div>

                        <span
                          className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0 ${
                            ans.isCorrect
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : ans.selectedIndex === null
                                ? 'text-slate-600 dark:text-slate-400'
                                : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {ans.isCorrect ? (
                            <>
                              <CheckCircle2 className="w-4 h-4" />
                              <span>Correct</span>
                            </>
                          ) : ans.selectedIndex === null ? (
                            <>
                              <HelpCircle className="w-4 h-4" />
                              <span>Unanswered</span>
                            </>
                          ) : (
                            <>
                              <XCircle className="w-4 h-4" />
                              <span>Incorrect</span>
                            </>
                          )}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                          <span className="text-slate-500 dark:text-slate-400">Your answer: </span>
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {ans.selectedIndex !== null
                              ? ans.options[ans.selectedIndex]
                              : 'Not answered'}
                          </span>
                        </div>
                        <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30">
                          <span className="text-emerald-700 dark:text-emerald-400">
                            Correct answer:{' '}
                          </span>
                          <span className="font-medium text-emerald-900 dark:text-emerald-200">
                            {ans.options[ans.correctIndex]}
                          </span>
                        </div>
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        <strong className="text-slate-800 dark:text-slate-200">Explanation: </strong>
                        {ans.explanation}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        {ans.sourceLabel ? (
                          <p className="text-[11px] text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
                            <BookOpenCheck className="w-3.5 h-3.5 shrink-0" />
                            <span>Source: {ans.sourceLabel}</span>
                          </p>
                        ) : (
                          <span />
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            openDoubtDrawer({
                              subjectName: completedAttempt.subjectName,
                              examName: ans.examName || completedAttempt.examName,
                              contextLabel: `Question ${idx + 1} · ${origin}`,
                              prompt: `I have a doubt about this question (${origin}):\n"${ans.questionText}"\nMy choice: ${
                                ans.selectedIndex !== null ? ans.options[ans.selectedIndex] : 'Unanswered'
                              }\nCorrect answer: ${ans.options[ans.correctIndex]}\n\nCould you explain step-by-step why the correct answer works and clear up any confusion?`,
                            })
                          }
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-indigo-200 dark:border-indigo-800/80 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <MessageCircleQuestion className="w-3.5 h-3.5" />
                          <span>Ask Doubt</span>
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </section>
          );
        })()}
      </div>
    );
  }

  return null;
};
