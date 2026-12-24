import React, { useState } from 'react';
import { CheckCircle2, Circle, Layers, Pencil, Plus, Trash2 } from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import type {
  DifficultyLevel,
  KnowledgeLevel,
  PriorityLevel,
  Subject,
} from '../types/study';

export const SubjectsView: React.FC = () => {
  const {
    exams,
    subjects,
    topics,
    addSubject,
    updateSubject,
    deleteSubject,
    addTopic,
    toggleTopicCompleted,
    deleteTopic,
  } = useStudy();

  const [subjModalOpen, setSubjModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [name, setName] = useState('');
  const [examId, setExamId] = useState('');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('medium');
  const [priority, setPriority] = useState<PriorityLevel>('medium');
  const [knowledgeLevel, setKnowledgeLevel] = useState<KnowledgeLevel>('intermediate');
  const [subjError, setSubjError] = useState<string | null>(null);

  // Per-subject inline topic creation
  const [newTopicText, setNewTopicText] = useState<Record<string, string>>({});
  const [newTopicMinutes, setNewTopicMinutes] = useState<Record<string, number>>({});

  const openCreateSubject = () => {
    setEditingSubject(null);
    setName('');
    setExamId(exams[0]?.id || '');
    setDifficulty('medium');
    setPriority('high');
    setKnowledgeLevel('intermediate');
    setSubjError(null);
    setSubjModalOpen(true);
  };

  const openEditSubject = (s: Subject) => {
    setEditingSubject(s);
    setName(s.name);
    setExamId(s.examId || '');
    setDifficulty(s.difficulty);
    setPriority(s.priority);
    setKnowledgeLevel(s.knowledgeLevel);
    setSubjError(null);
    setSubjModalOpen(true);
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setSubjError('Subject name is required.');
      return;
    }
    if (editingSubject) {
      await updateSubject(editingSubject.id, {
        name: name.trim(),
        examId: examId || '',
        difficulty,
        priority,
        knowledgeLevel,
      });
    } else {
      await addSubject({
        name: name.trim(),
        ...(examId ? { examId } : {}),
        difficulty,
        priority,
        knowledgeLevel,
        color: '#4F46E5',
      });
    }
    setSubjModalOpen(false);
  };

  const handleAddTopic = async (subject: Subject, e: React.FormEvent) => {
    e.preventDefault();
    const title = (newTopicText[subject.id] || '').trim();
    if (!title) return;
    const mins = Math.max(10, Math.min(300, Number(newTopicMinutes[subject.id]) || 45));
    await addTopic({
      subjectId: subject.id,
      title,
      difficulty: subject.difficulty,
      priority: subject.priority,
      estimatedMinutes: mins,
      completed: false,
    });
    setNewTopicText((prev) => ({ ...prev, [subject.id]: '' }));
  };

  return (
    <div className="space-y-6">
      <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-editorial text-xl font-semibold text-slate-900 dark:text-white">
            Subjects &amp; Syllabus Topics
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Organize subjects, difficulty levels, priorities, and topic-by-topic syllabus completion.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateSubject}
          className="px-4 py-2 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Subject</span>
        </button>
      </section>

      {subjects.length === 0 ? (
        <div className="editorial-surface py-12 px-6 text-center space-y-3">
          <Layers className="w-9 h-9 text-slate-400 mx-auto" />
          <p className="text-sm text-slate-600 dark:text-slate-400">
            No subjects added yet. Add your subjects and break them down into study topics.
          </p>
          <button
            type="button"
            onClick={openCreateSubject}
            className="px-4 py-2 text-sm font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
          >
            Add First Subject
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {subjects.map((subj) => {
            const subjTopics = topics.filter((t) => t.subjectId === subj.id);
            const completedCount = subjTopics.filter((t) => t.completed).length;
            const pct =
              subjTopics.length > 0
                ? Math.round((completedCount / subjTopics.length) * 100)
                : 0;
            const linkedExam = exams.find((e) => e.id === subj.examId);

            return (
              <section
                key={subj.id}
                className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                      {subj.difficulty} difficulty · {subj.priority} priority ·{' '}
                      {subj.knowledgeLevel}
                      {linkedExam ? ` · ${linkedExam.title}` : ''}
                    </p>
                    <h3 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
                      {subj.name}
                    </h3>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditSubject(subj)}
                      aria-label={`Edit ${subj.name}`}
                      className="p-1.5 rounded-md text-slate-400 hover:text-indigo-600 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSubject(subj.id)}
                      aria-label={`Delete ${subj.name}`}
                      className="p-1.5 rounded-md text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Completion Bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-400">
                      Topic completion ({completedCount}/{subjTopics.length})
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-indigo-600 dark:text-indigo-400">
                      {pct}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 dark:bg-indigo-500 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {/* Topics List */}
                <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                  {subjTopics.length === 0 ? (
                    <li className="py-3 text-xs text-slate-500 dark:text-slate-400">
                      No topics added under {subj.name} yet.
                    </li>
                  ) : (
                    subjTopics.map((topic) => (
                      <li
                        key={topic.id}
                        className="py-2.5 flex items-center justify-between gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => toggleTopicCompleted(topic)}
                          className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
                        >
                          {topic.completed ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          ) : (
                            <Circle className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                          <span
                            className={`text-sm truncate ${
                              topic.completed
                                ? 'line-through text-slate-400 dark:text-slate-500'
                                : 'text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {topic.title}
                          </span>
                        </button>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                            {topic.estimatedMinutes}m
                          </span>
                          <button
                            type="button"
                            onClick={() => deleteTopic(topic.id)}
                            aria-label={`Delete topic ${topic.title}`}
                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </li>
                    ))
                  )}
                </ul>

                {/* Add Topic Inline Form */}
                <form
                  onSubmit={(e) => handleAddTopic(subj, e)}
                  className="pt-2 flex items-center gap-2"
                >
                  <input
                    type="text"
                    aria-label={`New topic for ${subj.name}`}
                    value={newTopicText[subj.id] || ''}
                    onChange={(e) =>
                      setNewTopicText((prev) => ({ ...prev, [subj.id]: e.target.value }))
                    }
                    placeholder="Add syllabus topic..."
                    className="flex-1 min-w-0 px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="number"
                    aria-label={`Estimated minutes for topic in ${subj.name}`}
                    min={10}
                    max={300}
                    step={5}
                    value={newTopicMinutes[subj.id] ?? 45}
                    onChange={(e) =>
                      setNewTopicMinutes((prev) => ({
                        ...prev,
                        [subj.id]: Number(e.target.value),
                      }))
                    }
                    className="w-20 px-2.5 py-1.5 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-indigo-600 text-white hover:bg-slate-800 dark:hover:bg-indigo-700 cursor-pointer whitespace-nowrap"
                  >
                    Add
                  </button>
                </form>
              </section>
            );
          })}
        </div>
      )}

      {subjModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="subj-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-md editorial-surface p-6 shadow-xl space-y-4">
            <h3
              id="subj-modal-title"
              className="font-display text-lg font-bold text-slate-900 dark:text-white"
            >
              {editingSubject ? 'Edit Subject' : 'Add Subject'}
            </h3>
            {subjError && (
              <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                {subjError}
              </p>
            )}
            <form onSubmit={handleSaveSubject} className="space-y-4">
              <div>
                <label
                  htmlFor="subj-name"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Subject Name
                </label>
                <input
                  id="subj-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Operating Systems"
                  required
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="subj-exam"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Linked Examination
                </label>
                <select
                  id="subj-exam"
                  value={examId}
                  onChange={(e) => setExamId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="">General / Unassigned</option>
                  {exams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="subj-diff"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Difficulty
                  </label>
                  <select
                    id="subj-diff"
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
                    className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="subj-prio"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Priority
                  </label>
                  <select
                    id="subj-prio"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                    className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="subj-know"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Knowledge
                  </label>
                  <select
                    id="subj-know"
                    value={knowledgeLevel}
                    onChange={(e) => setKnowledgeLevel(e.target.value as KnowledgeLevel)}
                    className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setSubjModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
                >
                  {editingSubject ? 'Save Changes' : 'Add Subject'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
