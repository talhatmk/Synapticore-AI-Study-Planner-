import React, { useMemo, useState } from 'react';
import { CheckCircle2, Eye, History, MessageCircleQuestion, RotateCcw, X, XCircle } from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import type { Quiz, QuizAttempt } from '../types/study';
import { buildRetryIncorrectQuiz, formatQuestionOriginLabel } from '../utils/pyq';
import { formatDurationSeconds } from '../utils/quizEval';

interface HistoryViewProps {
  onGoToQuiz: () => void;
  onGoToPyqQuiz: () => void;
  onLaunchRetryQuiz: (quiz: Quiz) => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  onGoToQuiz,
  onGoToPyqQuiz,
  onLaunchRetryQuiz,
}) => {
  const { profile, quizAttempts, saveQuizSession, openDoubtDrawer } = useStudy();
  const [selectedAttempt, setSelectedAttempt] = useState<QuizAttempt | null>(null);

  const sortedAttempts = useMemo(
    () =>
      [...quizAttempts].sort((a, b) =>
        b.completedAt.localeCompare(a.completedAt),
      ),
    [quizAttempts],
  );

  const handleRetryMissed = async (attempt: QuizAttempt) => {
    const retryQuiz = buildRetryIncorrectQuiz(
      attempt,
      profile?.uid || 'demo_student_01',
    );
    if (!retryQuiz) return;
    const saved = await saveQuizSession(retryQuiz);
    setSelectedAttempt(null);
    onLaunchRetryQuiz(saved);
  };

  return (
    <div className="space-y-6">
      <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-editorial text-xl font-semibold text-slate-900 dark:text-white">
            Quiz Attempt History
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Review scores, marks, question year provenance, and retry missed questions from past attempts.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onGoToPyqQuiz}
            className="px-4 py-2 text-sm font-semibold rounded-xl border border-indigo-600 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 cursor-pointer whitespace-nowrap"
          >
            New PYQ Quiz
          </button>
          <button
            type="button"
            onClick={onGoToQuiz}
            className="px-4 py-2 text-sm font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer whitespace-nowrap shadow-xs shadow-indigo-600/20"
          >
            New AI Quiz
          </button>
        </div>
      </section>

      <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        {sortedAttempts.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <History className="w-9 h-9 text-slate-400 mx-auto" />
            <p className="text-sm text-slate-600 dark:text-slate-400">
              You have not completed any quizzes yet.
            </p>
            <button
              type="button"
              onClick={onGoToPyqQuiz}
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
            >
              Start a PYQ Quiz
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-4">Quiz Title</th>
                  <th className="py-2.5 px-3">Source / Exam</th>
                  <th className="py-2.5 px-3">Difficulty</th>
                  <th className="py-2.5 px-3 text-right">Score &amp; Marks</th>
                  <th className="py-2.5 px-3 text-right">Time</th>
                  <th className="py-2.5 px-3">Attempted</th>
                  <th className="py-2.5 pl-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {sortedAttempts.map((att) => {
                  const hasMissed = att.incorrectCount + att.unansweredCount > 0;
                  const marksScored = att.marksScored ?? att.correctCount;
                  const totalMarks = att.totalMarks ?? att.totalQuestions;
                  return (
                    <tr key={att.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3.5 pr-4">
                        <p className="font-medium text-slate-900 dark:text-white">
                          {att.quizTitle}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {att.subjectName || 'General'}
                          {att.topicName ? ` · ${att.topicName}` : ''}
                        </p>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-600 dark:text-slate-300 max-w-xs truncate">
                        {att.examName
                          ? `${att.examName}${att.quizMode === 'retry_incorrect' ? ' (Retry)' : ' PYQ'}`
                          : att.materialTitle || 'Study Material'}
                      </td>
                      <td className="py-3.5 px-3 text-xs capitalize text-slate-600 dark:text-slate-300">
                        {att.difficulty}
                      </td>
                      <td className="py-3.5 px-3 font-mono text-xs tabular-nums text-right whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            att.scorePercent >= 75
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : att.scorePercent >= 50
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {att.scorePercent}%
                        </span>{' '}
                        <span className="text-slate-500 dark:text-slate-400">
                          ({marksScored}/{totalMarks})
                        </span>
                      </td>
                      <td className="py-3.5 px-3 font-mono text-xs tabular-nums text-right text-slate-600 dark:text-slate-300">
                        {formatDurationSeconds(att.timeTakenSeconds)}
                      </td>
                      <td className="py-3.5 px-3 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {new Date(att.completedAt).toLocaleDateString()}
                      </td>
                      <td className="py-3.5 pl-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {hasMissed && (
                            <button
                              type="button"
                              onClick={() => handleRetryMissed(att)}
                              title="Practice missed questions again"
                              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-amber-400 dark:border-amber-700 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Retry Missed</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelectedAttempt(att)}
                            aria-label={`Review ${att.quizTitle}`}
                            className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Review</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedAttempt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="review-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-3xl max-h-[85vh] editorial-surface shadow-xl flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div>
                <h3
                  id="review-modal-title"
                  className="font-display text-lg font-bold text-slate-900 dark:text-white"
                >
                  {selectedAttempt.quizTitle}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                  Accuracy: {selectedAttempt.scorePercent}% · Marks:{' '}
                  {selectedAttempt.marksScored ?? selectedAttempt.correctCount}/
                  {selectedAttempt.totalMarks ?? selectedAttempt.totalQuestions} · Time:{' '}
                  {formatDurationSeconds(selectedAttempt.timeTakenSeconds)}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {selectedAttempt.incorrectCount + selectedAttempt.unansweredCount > 0 && (
                  <button
                    type="button"
                    onClick={() => handleRetryMissed(selectedAttempt)}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-amber-500/80 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Practice Incorrect Again</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedAttempt(null)}
                  aria-label="Close review modal"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {selectedAttempt.answers.map((ans, idx) => {
                const hasOrigin =
                  ans.examName !== undefined || ans.isAuthenticPyq !== undefined;
                const origin = hasOrigin
                  ? ans.originLabel ||
                    formatQuestionOriginLabel({
                      isAuthenticPyq: ans.isAuthenticPyq,
                      examName: ans.examName || selectedAttempt.examName,
                      examYear: ans.examYear,
                    })
                  : null;
                return (
                  <div
                    key={ans.questionId}
                    className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-0.5">
                        {origin && (
                          <p
                            className={`text-xs font-semibold ${
                              ans.isAuthenticPyq === false
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-indigo-700 dark:text-indigo-300'
                            }`}
                          >
                            Question {idx + 1}: {origin}
                          </p>
                        )}
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          {origin ? ans.questionText : `${idx + 1}. ${ans.questionText}`}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${
                          ans.isCorrect
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {ans.isCorrect ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Correct</span>
                          </>
                        ) : (
                          <>
                            <XCircle className="w-3.5 h-3.5" />
                            <span>
                              {ans.selectedIndex === null ? 'Unanswered' : 'Incorrect'}
                            </span>
                          </>
                        )}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Your choice:{' '}
                      <strong>
                        {ans.selectedIndex !== null
                          ? ans.options[ans.selectedIndex]
                          : 'Unanswered'}
                      </strong>{' '}
                      · Correct: <strong>{ans.options[ans.correctIndex]}</strong>
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {ans.explanation}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      {ans.sourceLabel ? (
                        <p className="text-[11px] text-slate-400 dark:text-slate-500">
                          Source: {ans.sourceLabel}
                        </p>
                      ) : (
                        <span />
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          openDoubtDrawer({
                            subjectName: selectedAttempt.subjectName,
                            examName: ans.examName || selectedAttempt.examName,
                            contextLabel: `${selectedAttempt.quizTitle} · Q${idx + 1}`,
                            prompt: `Help me understand Question ${idx + 1} from ${selectedAttempt.quizTitle}:\n"${ans.questionText}"\nMy choice: ${
                              ans.selectedIndex !== null ? ans.options[ans.selectedIndex] : 'Unanswered'
                            }\nCorrect answer: ${ans.options[ans.correctIndex]}`,
                          })
                        }
                        className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-indigo-200 dark:border-indigo-800/80 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <MessageCircleQuestion className="w-3.5 h-3.5" />
                        <span>Ask Doubt</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
