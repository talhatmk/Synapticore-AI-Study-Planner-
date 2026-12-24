import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  GraduationCap,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import type { Exam } from '../types/study';
import { calculateDaysRemaining, formatIsoDate } from '../utils/planner';

export const ExamsView: React.FC = () => {
  const { exams, subjects, addExam, updateExam, deleteExam } = useStudy();
  const todayIso = useMemo(() => formatIsoDate(new Date()), []);

  const [viewMode, setViewMode] = useState<'cards' | 'calendar'>('cards');
  const [statusTab, setStatusTab] = useState<'all' | 'upcoming' | 'completed'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingExam, setEditingExam] = useState<Exam | null>(null);
  const [title, setTitle] = useState('');
  const [examDate, setExamDate] = useState(todayIso);
  const [targetScore, setTargetScore] = useState<number>(85);
  const [status, setStatus] = useState<'upcoming' | 'completed'>('upcoming');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const openCreate = () => {
    setEditingExam(null);
    setTitle('');
    setExamDate(todayIso);
    setTargetScore(85);
    setStatus('upcoming');
    setNotes('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (ex: Exam) => {
    setEditingExam(ex);
    setTitle(ex.title);
    setExamDate(ex.examDate);
    setTargetScore(ex.targetScore ?? 85);
    setStatus(ex.status);
    setNotes(ex.notes || '');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setFormError('Examination name is required.');
      return;
    }
    if (!examDate) {
      setFormError('Examination date is required.');
      return;
    }
    if (editingExam) {
      await updateExam(editingExam.id, {
        title: title.trim(),
        examDate,
        targetScore: Number(targetScore),
        status,
        notes: notes.trim(),
      });
    } else {
      await addExam({
        title: title.trim(),
        examDate,
        targetScore: Number(targetScore),
        status,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
    }
    setModalOpen(false);
  };

  const filteredExams = useMemo(() => {
    return [...exams]
      .filter((e) => (statusTab === 'all' ? true : e.status === statusTab))
      .sort((a, b) => a.examDate.localeCompare(b.examDate));
  }, [exams, statusTab]);

  // Group exams by month for Calendar / Timeline view
  const examsByMonth = useMemo(() => {
    const groups = new Map<string, Exam[]>();
    for (const ex of filteredExams) {
      const monthKey = ex.examDate.slice(0, 7); // YYYY-MM
      const list = groups.get(monthKey) ?? [];
      list.push(ex);
      groups.set(monthKey, list);
    }
    return Array.from(groups.entries());
  }, [filteredExams]);

  return (
    <div className="space-y-6">
      <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-editorial text-xl font-semibold text-slate-900 dark:text-white">
            Examination Schedule &amp; Countdowns
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Track upcoming university, competitive, and entrance exam dates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                viewMode === 'cards'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                viewMode === 'calendar'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Timeline
            </button>
          </div>

          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Examination</span>
          </button>
        </div>
      </section>

      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
        {(['all', 'upcoming', 'completed'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setStatusTab(tab)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer ${
              statusTab === tab
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {filteredExams.length === 0 ? (
        <div className="editorial-surface py-12 px-6 text-center space-y-3">
          <GraduationCap className="w-9 h-9 text-slate-400 mx-auto" />
          <p className="text-sm text-slate-600 dark:text-slate-400">
            No examinations found in this view.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2 text-sm font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
          >
            Add First Examination
          </button>
        </div>
      ) : viewMode === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredExams.map((ex) => {
            const daysLeft = calculateDaysRemaining(ex.examDate, todayIso);
            const linkedCount = subjects.filter((s) => s.examId === ex.id).length;
            return (
              <article
                key={ex.id}
                className="editorial-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300 dark:hover:border-slate-700 transition-colors flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      <span className="font-mono tabular-nums">{ex.examDate}</span> ·{' '}
                      <span
                        className={
                          ex.status === 'completed'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-indigo-600 dark:text-indigo-400'
                        }
                      >
                        {ex.status === 'completed' ? 'Completed' : 'Upcoming'}
                      </span>
                    </p>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(ex)}
                        aria-label={`Edit ${ex.title}`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-indigo-600 cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteExam(ex.id)}
                        aria-label={`Delete ${ex.title}`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {ex.title}
                  </h3>

                  {ex.notes && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {ex.notes}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                  <div className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {ex.status === 'completed'
                      ? 'Assessment finished'
                      : daysLeft > 0
                        ? `${daysLeft} day${daysLeft === 1 ? '' : 's'} remaining`
                        : daysLeft === 0
                          ? 'Exam is today'
                          : `${Math.abs(daysLeft)}d past date`}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">
                    {linkedCount} subject{linkedCount === 1 ? '' : 's'}
                    {ex.targetScore ? ` · Target ${ex.targetScore}%` : ''}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="space-y-6">
          {examsByMonth.map(([monthKey, monthExams]) => {
            const [y, m] = monthKey.split('-').map(Number);
            const monthLabel = new Date(y, (m || 1) - 1, 1).toLocaleDateString('en-US', {
              month: 'long',
              year: 'numeric',
            });
            return (
              <section
                key={monthKey}
                className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4"
              >
                <div className="flex items-center gap-2 text-sm font-display font-semibold text-slate-900 dark:text-white">
                  <Calendar className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span>{monthLabel}</span>
                </div>
                <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                  {monthExams.map((ex) => {
                    const daysLeft = calculateDaysRemaining(ex.examDate, todayIso);
                    return (
                      <li
                        key={ex.id}
                        className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                      >
                        <div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-white">
                            {ex.title}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {ex.examDate} · Target {ex.targetScore ?? 85}%
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {ex.status === 'completed'
                              ? 'Completed'
                              : `${Math.max(0, daysLeft)} days left`}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateExam(ex.id, {
                                status: ex.status === 'completed' ? 'upcoming' : 'completed',
                              })
                            }
                            className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              {ex.status === 'completed' ? 'Reopen' : 'Mark Completed'}
                            </span>
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="exam-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-md editorial-surface p-6 shadow-xl space-y-4">
            <h3
              id="exam-modal-title"
              className="font-display text-lg font-bold text-slate-900 dark:text-white"
            >
              {editingExam ? 'Edit Examination' : 'Add Examination'}
            </h3>

            {formError && (
              <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                {formError}
              </p>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="exam-title"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Examination Name
                </label>
                <input
                  id="exam-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., GATE CS 2027"
                  required
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="exam-date"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Exam Date
                  </label>
                  <input
                    id="exam-date"
                    type="date"
                    value={examDate}
                    onChange={(e) => setExamDate(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="exam-target"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Target Score (%)
                  </label>
                  <input
                    id="exam-target"
                    type="number"
                    min={1}
                    max={100}
                    value={targetScore}
                    onChange={(e) => setTargetScore(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="exam-status"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Status
                </label>
                <select
                  id="exam-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'upcoming' | 'completed')}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="upcoming">Upcoming</option>
                  <option value="completed">Completed</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="exam-notes"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Notes
                </label>
                <textarea
                  id="exam-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
                >
                  {editingExam ? 'Save Changes' : 'Create Examination'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
