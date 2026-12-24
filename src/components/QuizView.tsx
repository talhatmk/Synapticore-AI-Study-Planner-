import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BrainCircuit,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  MessageCircleQuestion,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import type {
  Quiz,
  QuizAttempt,
  QuizDifficulty,
  StudyMaterial,
} from '../types/study';
import { evaluateQuizAttempt, formatDurationSeconds } from '../utils/quizEval';

interface QuizViewProps {
  preselectedMaterial: StudyMaterial | null;
  onClearPreselected: () => void;
  onGoToMaterials: () => void;
  onGoToHistory: () => void;
}

export const QuizView: React.FC<QuizViewProps> = ({
  preselectedMaterial,
  onClearPreselected,
  onGoToMaterials,
  onGoToHistory,
}) => {
  const {
    profile,
    materials,
    quizzes,
    generateQuizFromMaterial,
    saveQuizAttempt,
    openDoubtDrawer,
  } = useStudy();

  // Stage: 'config' | 'taking' | 'result'
  const [stage, setStage] = useState<'config' | 'taking' | 'result'>('config');

  // Config state
  const [selectedMaterialId, setSelectedMaterialId] = useState(
    preselectedMaterial?.id || materials[0]?.id || '',
  );
  const [quizTitle, setQuizTitle] = useState('');
  const [questionCount, setQuestionCount] = useState(5);
  const [difficulty, setDifficulty] = useState<QuizDifficulty>('mixed');
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(10);
  const [generating, setGenerating] = useState(false);
  const [generatingElapsed, setGeneratingElapsed] = useState(0);
  const [genError, setGenError] = useState<string | null>(null);

  // Active quiz runner state
  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number | null>>({});
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);

  // Result state
  const [completedAttempt, setCompletedAttempt] = useState<QuizAttempt | null>(null);

  useEffect(() => {
    if (preselectedMaterial) {
      setSelectedMaterialId(preselectedMaterial.id);
      setQuizTitle(`${preselectedMaterial.title} — Practice Quiz`);
      setStage('config');
      onClearPreselected();
    }
  }, [preselectedMaterial, onClearPreselected]);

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

  // Quiz timer effect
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
    setElapsedSeconds(0);
    setConfirmSubmitOpen(false);
    setCompletedAttempt(null);
    setStage('taking');
  };

  const handleGenerateQuiz = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setGenError(null);

    const mat = materials.find((m) => m.id === selectedMaterialId) || materials[0];
    if (!mat) {
      setGenError('Please upload or select a study material first.');
      return;
    }

    setGenerating(true);
    try {
      const quiz = await generateQuizFromMaterial({
        material: mat,
        difficulty,
        questionCount,
        timeLimitMinutes,
        title: quizTitle.trim() || `${mat.title} — Practice Quiz`,
      });
      startQuizSession(quiz);
    } catch (err) {
      setGenError(
        err instanceof Error
          ? err.message
          : 'AI quiz generation failed. Please retry.',
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleSelectOption = (questionId: string, optionIdx: number) => {
    setSelectedAnswers((prev) => ({ ...prev, [questionId]: optionIdx }));
  };

  const handleSubmitQuiz = async () => {
    if (!activeQuiz) return;
    const attempt = evaluateQuizAttempt({
      attemptId: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      userId: profile?.uid || 'demo_student_01',
      quiz: activeQuiz,
      selectedAnswers,
      timeTakenSeconds: elapsedSeconds,
    });
    await saveQuizAttempt(attempt);
    setCompletedAttempt(attempt);
    setConfirmSubmitOpen(false);
    setStage('result');
  };

  // --- STAGE 1: QUIZ CONFIGURATION ---
  if (stage === 'config') {
    return (
      <div className="space-y-6">
        <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-5">
          <div>
            <h2 className="font-editorial text-xl font-semibold text-slate-900 dark:text-white">
              AI-Powered Quiz Generator
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Select an uploaded PDF or study material to generate grounded multiple-choice questions with explanations.
            </p>
          </div>

          {materials.length === 0 ? (
            <div className="py-10 text-center space-y-3 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
              <BrainCircuit className="w-9 h-9 text-slate-400 mx-auto" />
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Upload a PDF in Study Materials before generating an AI quiz.
              </p>
              <button
                type="button"
                onClick={onGoToMaterials}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
              >
                Go to Study Materials
              </button>
            </div>
          ) : (
            <form onSubmit={handleGenerateQuiz} className="space-y-4">
              {genError && (
                <div
                  role="alert"
                  className="p-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-sm text-red-800 dark:text-red-200"
                >
                  <span className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>{genError}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleGenerateQuiz()}
                    className="px-3 py-1.5 text-xs font-semibold rounded-md bg-red-700 text-white hover:bg-red-800 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Retry Generation</span>
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="quiz-material"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Source Study Material
                  </label>
                  <select
                    id="quiz-material"
                    value={selectedMaterialId || materials[0]?.id || ''}
                    onChange={(e) => setSelectedMaterialId(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    {materials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title} ({m.subjectName || 'General'})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="quiz-title"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Quiz Title (optional)
                  </label>
                  <input
                    id="quiz-title"
                    type="text"
                    value={quizTitle}
                    onChange={(e) => setQuizTitle(e.target.value)}
                    placeholder="Auto-named from material if left blank"
                    className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor="quiz-count"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Number of Questions
                  </label>
                  <select
                    id="quiz-count"
                    value={questionCount}
                    onChange={(e) => setQuestionCount(Number(e.target.value))}
                    className="w-full px-3 py-2.5 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value={3}>3 Questions</option>
                    <option value={5}>5 Questions</option>
                    <option value={8}>8 Questions</option>
                    <option value={10}>10 Questions</option>
                    <option value={12}>12 Questions</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="quiz-difficulty"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Difficulty Level
                  </label>
                  <select
                    id="quiz-difficulty"
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as QuizDifficulty)}
                    className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="mixed">Mixed Difficulty</option>
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="quiz-timer"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Optional Timer (minutes)
                  </label>
                  <select
                    id="quiz-timer"
                    value={timeLimitMinutes}
                    onChange={(e) => setTimeLimitMinutes(Number(e.target.value))}
                    className="w-full px-3 py-2.5 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value={0}>Untimed</option>
                    <option value={5}>5 Minutes</option>
                    <option value={10}>10 Minutes</option>
                    <option value={15}>15 Minutes</option>
                    <option value={25}>25 Minutes</option>
                  </select>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={generating}
                  className="px-5 py-2.5 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60 transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <BrainCircuit className="w-4 h-4" />
                  <span>
                    {generating
                      ? `Generating Quiz${generatingElapsed > 0 ? ` (${generatingElapsed}s)` : ''}...`
                      : 'Generate Quiz with AI'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Saved Quizzes Ready to Practice */}
        {quizzes.length > 0 && (
          <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Generated Quizzes
            </h3>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {quizzes.map((q) => (
                <div
                  key={q.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {q.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {q.subjectName || 'General'} · {q.difficulty} ·{' '}
                      <span className="font-mono tabular-nums">
                        {q.questionCount} questions
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => startQuizSession(q)}
                    className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-indigo-600 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 cursor-pointer whitespace-nowrap self-start sm:self-auto"
                  >
                    Start Quiz
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  // --- STAGE 2: ACTIVE QUIZ RUNNER ---
  if (stage === 'taking' && activeQuiz) {
    const questions = activeQuiz.questions;
    const currentQ = questions[currentIdx];
    const answeredCount = questions.filter(
      (q) => selectedAnswers[q.id] !== undefined && selectedAnswers[q.id] !== null,
    ).length;
    const progressPct = Math.round(((currentIdx + 1) / questions.length) * 100);

    return (
      <div className="space-y-6">
        {/* Quiz Header Bar */}
        <section className="editorial-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {activeQuiz.subjectName || 'General'} · {activeQuiz.difficulty}
            </p>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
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
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer whitespace-nowrap"
            >
              Submit Quiz
            </button>
          </div>
        </section>

        {/* Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span className="font-mono tabular-nums">
              Question {currentIdx + 1} of {questions.length}
            </span>
            <span className="font-mono tabular-nums">
              {answeredCount} of {questions.length} answered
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
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="capitalize">
                {currentQ.difficulty} difficulty
                {currentQ.relatedTopic ? ` · ${currentQ.relatedTopic}` : ''}
              </span>
              <span className="font-mono tabular-nums">Q{currentIdx + 1}</span>
            </div>

            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white leading-snug">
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
                    onClick={() => handleSelectOption(currentQ.id, idx)}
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

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                disabled={currentIdx === 0}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Previous</span>
              </button>

              {currentIdx < questions.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                  className="px-4 py-2 text-sm font-semibold rounded-lg bg-slate-900 dark:bg-indigo-600 text-white hover:bg-slate-800 dark:hover:bg-indigo-700 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmSubmitOpen(true)}
                  className="px-4 py-2 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
                >
                  Review &amp; Submit
                </button>
              )}
            </div>
          </section>

          {/* Question Navigator Sidebar */}
          <aside className="lg:col-span-4 editorial-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4 h-fit">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Question Navigator
            </h3>
            <div className="grid grid-cols-5 gap-2">
              {questions.map((q, idx) => {
                const isAnswered =
                  selectedAnswers[q.id] !== undefined && selectedAnswers[q.id] !== null;
                const isCurrent = idx === currentIdx;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIdx(idx)}
                    aria-label={`Jump to question ${idx + 1}`}
                    className={`h-10 rounded-lg font-mono text-xs font-semibold tabular-nums border transition-colors cursor-pointer ${
                      isCurrent
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : isAnswered
                          ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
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
            aria-labelledby="confirm-submit-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-4"
          >
            <div className="w-full max-w-md editorial-surface p-6 shadow-xl space-y-4">
              <h3
                id="confirm-submit-title"
                className="font-display text-lg font-bold text-slate-900 dark:text-white"
              >
                Submit Quiz Attempt?
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                You have answered{' '}
                <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                  {answeredCount}
                </strong>{' '}
                of{' '}
                <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                  {questions.length}
                </strong>{' '}
                questions in{' '}
                <span className="font-mono tabular-nums">
                  {formatDurationSeconds(elapsedSeconds)}
                </span>
                . Once submitted, your answers will be evaluated and saved to Quiz History.
              </p>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmSubmitOpen(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Continue Quiz
                </button>
                <button
                  type="button"
                  onClick={handleSubmitQuiz}
                  className="px-4 py-2 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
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

  // --- STAGE 3: QUIZ RESULTS & EXPLANATIONS ---
  if (stage === 'result' && completedAttempt) {
    return (
      <div className="space-y-6">
        <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Quiz Evaluation Complete · {completedAttempt.subjectName || 'General'}
              </p>
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                {completedAttempt.quizTitle}
              </h2>
            </div>

            <div className="flex flex-wrap gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onGoToHistory}
                className="px-3.5 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                View Quiz History
              </button>
              <button
                type="button"
                onClick={() => setStage('config')}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
              >
                New Quiz
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Score</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
                {completedAttempt.scorePercent}%
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Marks</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {completedAttempt.correctCount}/{completedAttempt.totalQuestions}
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
              <p className="text-xs text-slate-500 dark:text-slate-400">Time Taken</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {formatDurationSeconds(completedAttempt.timeTakenSeconds)}
              </p>
            </div>
          </div>
        </section>

        {/* Detailed Question Review */}
        <section className="space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Answer Review &amp; Explanations
          </h3>
          {completedAttempt.answers.map((ans, idx) => (
            <article
              key={ans.questionId}
              className="editorial-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {idx + 1}. {ans.questionText}
                </p>
                <span
                  className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0 ${
                    ans.isCorrect
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-700 dark:text-red-400'
                  }`}
                >
                  {ans.isCorrect ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Correct</span>
                    </>
                  ) : (
                    <>
                      <XCircle className="w-4 h-4" />
                      <span>{ans.selectedIndex === null ? 'Unanswered' : 'Incorrect'}</span>
                    </>
                  )}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                  <span className="text-slate-500 dark:text-slate-400">Your answer: </span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {ans.selectedIndex !== null ? ans.options[ans.selectedIndex] : 'Not answered'}
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30">
                  <span className="text-emerald-700 dark:text-emerald-400">Correct answer: </span>
                  <span className="font-medium text-emerald-900 dark:text-emerald-200">
                    {ans.options[ans.correctIndex]}
                  </span>
                </div>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                <strong className="text-slate-800 dark:text-slate-200">Explanation: </strong>
                {ans.explanation}
              </p>

              <div className="pt-1 flex justify-end">
                <button
                  type="button"
                  onClick={() =>
                    openDoubtDrawer({
                      subjectName: completedAttempt.subjectName,
                      contextLabel: `${completedAttempt.quizTitle} · Q${idx + 1}`,
                      prompt: `Please explain Question ${idx + 1} step-by-step:\n"${ans.questionText}"\nCorrect answer: ${ans.options[ans.correctIndex]}\nMy answer: ${
                        ans.selectedIndex !== null ? ans.options[ans.selectedIndex] : 'Unanswered'
                      }`,
                    })
                  }
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-indigo-200 dark:border-indigo-800/80 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <MessageCircleQuestion className="w-3.5 h-3.5" />
                  <span>Ask Doubt</span>
                </button>
              </div>
            </article>
          ))}
        </section>
      </div>
    );
  }

  return null;
};
