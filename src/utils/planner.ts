import type {
  Exam,
  PreferredStudyTime,
  PriorityLevel,
  StudyTask,
  Subject,
  Topic,
} from '../types/study';

export function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  return formatIsoDate(dt);
}

export function calculateDaysRemaining(examDateIso: string, todayIso: string): number {
  const [ey, em, ed] = examDateIso.split('-').map(Number);
  const [ty, tm, td] = todayIso.split('-').map(Number);
  const examUtc = Date.UTC(ey, (em || 1) - 1, ed || 1);
  const todayUtc = Date.UTC(ty, (tm || 1) - 1, td || 1);
  return Math.ceil((examUtc - todayUtc) / (1000 * 60 * 60 * 24));
}

const START_HOUR_BY_PREFERENCE: Record<PreferredStudyTime, number> = {
  morning: 8,
  afternoon: 14,
  evening: 18,
  night: 21,
};

function priorityWeight(priority: PriorityLevel): number {
  if (priority === 'high') return 3;
  if (priority === 'medium') return 2;
  return 1;
}

function difficultyWeight(diff: 'easy' | 'medium' | 'hard'): number {
  if (diff === 'hard') return 1.35;
  if (diff === 'medium') return 1.0;
  return 0.75;
}

function knowledgeFactor(level: 'beginner' | 'intermediate' | 'advanced'): number {
  if (level === 'beginner') return 1.3;
  if (level === 'intermediate') return 1.0;
  return 0.8;
}

export interface ScheduleGenerationInput {
  userId: string;
  exam: Exam;
  subjects: Subject[];
  topics: Topic[];
  existingTasks: StudyTask[];
  dailyStudyHours: number;
  preferredStudyTime: PreferredStudyTime;
  startDateIso: string;
  maxDays?: number;
}

/**
 * Generates a balanced study schedule across upcoming days without ever
 * exceeding the student's available daily study minutes (including existing pending tasks).
 */
export function generateStudySchedule(input: ScheduleGenerationInput): StudyTask[] {
  const {
    userId,
    exam,
    subjects,
    topics,
    existingTasks,
    dailyStudyHours,
    preferredStudyTime,
    startDateIso,
    maxDays = 14,
  } = input;

  const dailyBudgetMinutes = Math.max(30, Math.round(dailyStudyHours * 60));
  const daysUntilExam = Math.max(1, calculateDaysRemaining(exam.examDate, startDateIso));
  const horizonDays = Math.min(maxDays, daysUntilExam);

  const subjectMap = new Map<string, Subject>();
  for (const s of subjects) {
    subjectMap.set(s.id, s);
  }

  // Filter pending topics belonging to subjects of this exam (or all subjects if none linked directly)
  const linkedSubjects = subjects.filter((s) => !s.examId || s.examId === exam.id);
  const targetSubjectIds = new Set(
    (linkedSubjects.length > 0 ? linkedSubjects : subjects).map((s) => s.id),
  );

  interface QueueItem {
    subjectId: string;
    subjectName: string;
    topicId?: string;
    title: string;
    durationMinutes: number;
    priority: PriorityLevel;
    score: number;
  }

  const queue: QueueItem[] = [];

  for (const t of topics) {
    if (t.completed || !targetSubjectIds.has(t.subjectId)) continue;
    const subj = subjectMap.get(t.subjectId);
    if (!subj) continue;
    const score =
      (priorityWeight(t.priority) * 2 + priorityWeight(subj.priority)) *
      difficultyWeight(t.difficulty) *
      knowledgeFactor(subj.knowledgeLevel);
    queue.push({
      subjectId: subj.id,
      subjectName: subj.name,
      topicId: t.id,
      title: `Study: ${t.title}`,
      durationMinutes: Math.min(dailyBudgetMinutes, Math.max(25, t.estimatedMinutes || 60)),
      priority: t.priority,
      score,
    });
  }

  // If a subject has no pending topics, add a structured revision session for it
  for (const subj of linkedSubjects.length > 0 ? linkedSubjects : subjects) {
    const hasTopics = queue.some((q) => q.subjectId === subj.id);
    if (!hasTopics) {
      const score =
        priorityWeight(subj.priority) *
        3 *
        difficultyWeight(subj.difficulty) *
        knowledgeFactor(subj.knowledgeLevel);
      queue.push({
        subjectId: subj.id,
        subjectName: subj.name,
        title: `Focused Revision: ${subj.name}`,
        durationMinutes: Math.min(dailyBudgetMinutes, 60),
        priority: subj.priority,
        score,
      });
    }
  }

  // Sort highest priority/difficulty/weak-knowledge items first
  queue.sort((a, b) => b.score - a.score);

  if (queue.length === 0) {
    return [];
  }

  // Track already used minutes per date so we never exceed dailyStudyHours
  const usedMinutesByDate = new Map<string, number>();
  for (const task of existingTasks) {
    if (task.status === 'pending') {
      const prev = usedMinutesByDate.get(task.scheduledDate) ?? 0;
      usedMinutesByDate.set(task.scheduledDate, prev + task.durationMinutes);
    }
  }

  const generated: StudyTask[] = [];
  const nowIso = new Date().toISOString();
  const baseStartHour = START_HOUR_BY_PREFERENCE[preferredStudyTime] ?? 18;

  let itemIdx = 0;
  for (let dayOffset = 0; dayOffset < horizonDays && itemIdx < queue.length; dayOffset++) {
    const dateIso = addDaysIso(startDateIso, dayOffset);
    let usedToday = usedMinutesByDate.get(dateIso) ?? 0;

    while (itemIdx < queue.length) {
      const item = queue[itemIdx];
      const remainingBudget = dailyBudgetMinutes - usedToday;
      if (remainingBudget < 25) {
        break;
      }

      const allocated = Math.min(item.durationMinutes, remainingBudget);
      const startMinutesOffset = usedToday;
      const startH = Math.min(23, baseStartHour + Math.floor(startMinutesOffset / 60));
      const startM = startMinutesOffset % 60;
      const startTime = `${String(startH).padStart(2, '0')}:${String(startM).padStart(2, '0')}`;

      generated.push({
        id: `task_${Date.now()}_${dayOffset}_${generated.length}_${Math.random().toString(36).slice(2, 7)}`,
        userId,
        examId: exam.id,
        subjectId: item.subjectId,
        subjectName: item.subjectName,
        ...(item.topicId ? { topicId: item.topicId } : {}),
        title: allocated < item.durationMinutes ? `${item.title} (Part 1)` : item.title,
        scheduledDate: dateIso,
        startTime,
        durationMinutes: allocated,
        priority: item.priority,
        status: 'pending',
        notes: `Auto-scheduled for ${exam.title} (${item.subjectName})`,
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      usedToday += allocated;
      usedMinutesByDate.set(dateIso, usedToday);

      if (allocated < item.durationMinutes) {
        item.durationMinutes -= allocated;
        break;
      } else {
        itemIdx += 1;
      }
    }
  }

  return generated;
}

export function validateRegistrationInput(input: {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
}): string | null {
  if (!input.fullName.trim() || input.fullName.trim().length < 2) {
    return 'Full name must be at least 2 characters.';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    return 'Please enter a valid email address.';
  }
  if (input.password.length < 6) {
    return 'Password must be at least 6 characters.';
  }
  if (input.password !== input.confirmPassword) {
    return 'Passwords do not match.';
  }
  return null;
}
