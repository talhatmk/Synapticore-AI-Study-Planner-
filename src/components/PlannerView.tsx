import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Circle,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import type { PreferredStudyTime, PriorityLevel, StudyTask } from '../types/study';
import { addDaysIso, formatIsoDate } from '../utils/planner';
import { PomodoroTimer } from './PomodoroTimer';

export const PlannerView: React.FC = () => {
  const {
    profile,
    exams,
    subjects,
    tasks,
    addTask,
    updateTask,
    toggleTaskStatus,
    deleteTask,
    generateAndSaveSchedule,
  } = useStudy();

  const todayIso = useMemo(() => formatIsoDate(new Date()), []);
  const upcomingExams = useMemo(
    () => exams.filter((e) => e.status === 'upcoming'),
    [exams],
  );

  // Generator form state
  const [selectedExamId, setSelectedExamId] = useState(
    upcomingExams[0]?.id || exams[0]?.id || '',
  );
  const [dailyHours, setDailyHours] = useState(profile?.dailyStudyHours || 4);
  const [preferredTime, setPreferredTime] = useState<PreferredStudyTime>(
    profile?.preferredStudyTime || 'evening',
  );
  const [startDate, setStartDate] = useState(todayIso);
  const [genStatus, setGenStatus] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);

  // Filter & view state
  const [viewMode, setViewMode] = useState<'all' | 'today' | 'week'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'completed'>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | PriorityLevel>('all');

  // Task Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<StudyTask | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskSubjectId, setTaskSubjectId] = useState('');
  const [taskDate, setTaskDate] = useState(todayIso);
  const [taskTime, setTaskTime] = useState('18:00');
  const [taskDuration, setTaskDuration] = useState(60);
  const [taskPriority, setTaskPriority] = useState<PriorityLevel>('medium');
  const [taskNotes, setTaskNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const openCreateModal = () => {
    setEditingTask(null);
    setTaskTitle('');
    setTaskSubjectId(subjects[0]?.id || '');
    setTaskDate(todayIso);
    setTaskTime('18:00');
    setTaskDuration(60);
    setTaskPriority('medium');
    setTaskNotes('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (t: StudyTask) => {
    setEditingTask(t);
    setTaskTitle(t.title);
    setTaskSubjectId(t.subjectId || '');
    setTaskDate(t.scheduledDate);
    setTaskTime(t.startTime || '18:00');
    setTaskDuration(t.durationMinutes);
    setTaskPriority(t.priority);
    setTaskNotes(t.notes || '');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) {
      setFormError('Task title is required.');
      return;
    }
    if (taskDuration < 10 || taskDuration > 720) {
      setFormError('Duration must be between 10 and 720 minutes.');
      return;
    }
    const subj = subjects.find((s) => s.id === taskSubjectId);
    if (editingTask) {
      await updateTask(editingTask.id, {
        title: taskTitle.trim(),
        subjectId: subj?.id || '',
        subjectName: subj?.name || 'General',
        scheduledDate: taskDate,
        startTime: taskTime,
        durationMinutes: Number(taskDuration),
        priority: taskPriority,
        notes: taskNotes.trim(),
      });
    } else {
      await addTask({
        title: taskTitle.trim(),
        ...(subj ? { subjectId: subj.id, subjectName: subj.name } : { subjectName: 'General' }),
        scheduledDate: taskDate,
        startTime: taskTime,
        durationMinutes: Number(taskDuration),
        priority: taskPriority,
        status: 'pending',
        ...(taskNotes.trim() ? { notes: taskNotes.trim() } : {}),
      });
    }
    setModalOpen(false);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = selectedExamId || upcomingExams[0]?.id || exams[0]?.id;
    if (!targetId) {
      setGenStatus('Create an examination first so the planner has a target deadline.');
      return;
    }
    setGenerating(true);
    setGenStatus(null);
    try {
      const created = await generateAndSaveSchedule({
        examId: targetId,
        dailyStudyHours: Number(dailyHours) || 3,
        preferredStudyTime: preferredTime,
        startDateIso: startDate || todayIso,
      });
      if (created.length === 0) {
        setGenStatus(
          'No new blocks needed — either all topics are completed or your daily study hours are already filled.',
        );
      } else {
        setGenStatus(
          `Generated ${created.length} study session${created.length === 1 ? '' : 's'} within your ${dailyHours}h/day limit.`,
        );
      }
    } finally {
      setGenerating(false);
    }
  };

  const weekEndIso = useMemo(() => addDaysIso(todayIso, 6), [todayIso]);

  const filteredTasks = useMemo(() => {
    return tasks
      .filter((t) => {
        if (viewMode === 'today' && t.scheduledDate !== todayIso) return false;
        if (viewMode === 'week' && (t.scheduledDate < todayIso || t.scheduledDate > weekEndIso)) {
          return false;
        }
        if (statusFilter !== 'all' && t.status !== statusFilter) return false;
        if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
        return true;
      })
      .sort((a, b) => {
        const d = a.scheduledDate.localeCompare(b.scheduledDate);
        if (d !== 0) return d;
        return (a.startTime || '09:00').localeCompare(b.startTime || '09:00');
      });
  }, [tasks, viewMode, todayIso, weekEndIso, statusFilter, priorityFilter]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-6 min-w-0">
          {/* Schedule Generator Card */}
          <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-editorial text-xl font-semibold text-slate-900 dark:text-white">
              AI Study Schedule Generator
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Allocates pending topics by priority, difficulty, and deadline without exceeding your daily study hour budget.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add Manual Task</span>
          </button>
        </div>

        <form onSubmit={handleGenerate} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 pt-2">
          <div>
            <label
              htmlFor="gen-exam"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Target Examination
            </label>
            <select
              id="gen-exam"
              value={selectedExamId || upcomingExams[0]?.id || ''}
              onChange={(e) => setSelectedExamId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              {exams.length === 0 ? (
                <option value="">No exams available</option>
              ) : (
                exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.title} ({ex.examDate})
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label
              htmlFor="gen-hours"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Hours per Day
            </label>
            <input
              id="gen-hours"
              type="number"
              min={0.5}
              max={14}
              step={0.5}
              value={dailyHours}
              onChange={(e) => setDailyHours(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="gen-time"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Preferred Time
            </label>
            <select
              id="gen-time"
              value={preferredTime}
              onChange={(e) => setPreferredTime(e.target.value as PreferredStudyTime)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="morning">Morning (08:00+)</option>
              <option value="afternoon">Afternoon (14:00+)</option>
              <option value="evening">Evening (18:00+)</option>
              <option value="night">Night (21:00+)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="gen-start"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Start Date
            </label>
            <input
              id="gen-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={generating || exams.length === 0}
              className="w-full py-2 px-4 text-sm font-semibold rounded-lg border border-indigo-600 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              <span>{generating ? 'Scheduling...' : 'Generate Plan'}</span>
            </button>
          </div>
        </form>

        {genStatus && (
          <p className="text-sm text-indigo-700 dark:text-indigo-300 pt-1">{genStatus}</p>
        )}
      </section>

      {/* Filters & Task List */}
      <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start">
            {(['all', 'today', 'week'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === m
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {m === 'all' ? 'All Tasks' : m === 'today' ? 'Today' : 'Next 7 Days'}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Filter by completion status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'pending' | 'completed')}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending Only</option>
              <option value="completed">Completed Only</option>
            </select>

            <select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'all' | PriorityLevel)}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
            >
              <option value="all">All Priorities</option>
              <option value="high">High Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="low">Low Priority</option>
            </select>
          </div>
        </div>

        {filteredTasks.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <CalendarClock className="w-9 h-9 text-slate-400 mx-auto" />
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No study tasks match your current filters.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition-colors cursor-pointer"
            >
              Create First Study Task
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-4">Task</th>
                  <th className="py-2.5 px-3">Subject</th>
                  <th className="py-2.5 px-3">Schedule</th>
                  <th className="py-2.5 px-3 text-right">Duration</th>
                  <th className="py-2.5 px-3">Priority</th>
                  <th className="py-2.5 pl-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {filteredTasks.map((task) => {
                  const done = task.status === 'completed';
                  return (
                    <tr key={task.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 pr-4">
                        <div className="flex items-start gap-2.5">
                          <button
                            type="button"
                            onClick={() => toggleTaskStatus(task)}
                            aria-label={`Toggle completion for ${task.title}`}
                            className="mt-0.5 text-slate-400 hover:text-indigo-600 cursor-pointer shrink-0"
                          >
                            {done ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Circle className="w-4 h-4" />
                            )}
                          </button>
                          <div>
                            <p
                              className={`font-medium ${
                                done
                                  ? 'line-through text-slate-400 dark:text-slate-500'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {task.title}
                            </p>
                            {task.notes && (
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                {task.notes}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {task.subjectName || 'General'}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {task.scheduledDate} · {task.startTime || '09:00'}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs tabular-nums text-right text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {task.durationMinutes} min
                      </td>
                      <td className="py-3 px-3 text-xs capitalize whitespace-nowrap">
                        <span
                          className={
                            task.priority === 'high'
                              ? 'text-red-700 dark:text-red-400 font-medium'
                              : task.priority === 'medium'
                                ? 'text-amber-700 dark:text-amber-400 font-medium'
                                : 'text-slate-600 dark:text-slate-400'
                          }
                        >
                          {task.priority}
                        </span>
                      </td>
                      <td className="py-3 pl-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditModal(task)}
                          aria-label={`Edit ${task.title}`}
                          className="p-1.5 rounded-md text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteTask(task.id)}
                          aria-label={`Delete ${task.title}`}
                          className="p-1.5 rounded-md text-slate-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer ml-1"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
        </div>

        <div className="xl:col-span-4 xl:sticky xl:top-20">
          <PomodoroTimer tasks={tasks} onToggleTaskStatus={toggleTaskStatus} />
        </div>
      </div>

      {/* Task Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="task-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-lg editorial-surface p-6 shadow-xl space-y-4">
            <h3
              id="task-modal-title"
              className="font-display text-lg font-bold text-slate-900 dark:text-white"
            >
              {editingTask ? 'Edit Study Task' : 'New Study Task'}
            </h3>

            {formError && (
              <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                {formError}
              </p>
            )}

            <form onSubmit={handleSaveTask} className="space-y-4">
              <div>
                <label
                  htmlFor="task-title"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Task Title
                </label>
                <input
                  id="task-title"
                  type="text"
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="e.g., Practice Virtual Memory numericals"
                  required
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="task-subject"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Subject
                  </label>
                  <select
                    id="task-subject"
                    value={taskSubjectId}
                    onChange={(e) => setTaskSubjectId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="">General</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="task-priority"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Priority
                  </label>
                  <select
                    id="task-priority"
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value as PriorityLevel)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor="task-date"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Date
                  </label>
                  <input
                    id="task-date"
                    type="date"
                    value={taskDate}
                    onChange={(e) => setTaskDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="task-time"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Start Time
                  </label>
                  <input
                    id="task-time"
                    type="time"
                    value={taskTime}
                    onChange={(e) => setTaskTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="task-duration"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Duration (min)
                  </label>
                  <input
                    id="task-duration"
                    type="number"
                    min={10}
                    max={720}
                    step={5}
                    value={taskDuration}
                    onChange={(e) => setTaskDuration(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="task-notes"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Notes
                </label>
                <textarea
                  id="task-notes"
                  rows={2}
                  value={taskNotes}
                  onChange={(e) => setTaskNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
                >
                  {editingTask ? 'Save Changes' : 'Add Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
