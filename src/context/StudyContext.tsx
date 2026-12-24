import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  updatePassword,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  disableNetwork,
  doc,
  enableNetwork,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  createUserWithEmailAndPassword,
  db,
  googleAuthProvider,
  handleFirestoreError,
  OperationType,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  testFirestoreConnection,
  updateProfile as updateFirebaseProfile,
} from '../lib/firebase';
import { createSeedWorkspaceData, type StudyWorkspaceData } from '../data/demoSeed';
import { CURATED_PYQ_BANK, PYQ_EXAM_CATALOG } from '../data/pyqBank';
import type {
  AppNotification,
  DoubtMessage,
  DoubtSeedContext,
  Exam,
  FlashcardDeck,
  FlashcardFocusMode,
  PerformanceRecord,
  PreferredStudyTime,
  PyqQuestion,
  PyqSource,
  Quiz,
  QuizAttempt,
  QuizDifficulty,
  QuizQuestion,
  StudyMaterial,
  StudyTask,
  Subject,
  ThemeMode,
  Topic,
  UserProfile,
} from '../types/study';
import { registerSW } from 'virtual:pwa-register';
import { generateStudySchedule, formatIsoDate } from '../utils/planner';
import { computePyqPerformanceSummary, selectPyqQuestions } from '../utils/pyq';
import { buildPerformanceRecordFromAttempt } from '../utils/quizEval';
import { applyCardRecallDecision } from '../utils/flashcards';
import {
  buildOfflineMaterialEntry,
  buildOfflineQuizEntry,
  deleteOfflineMaterial,
  deleteOfflineQuiz,
  enqueuePendingSyncOp,
  getOfflineMaterial,
  listOfflineMaterialsForUser,
  listOfflineQuizzesForUser,
  listPendingSyncOps,
  loadWorkspaceSnapshot,
  mergeOfflineCachedItems,
  putOfflineMaterial,
  putOfflineQuiz,
  removePendingSyncOp,
  saveWorkspaceSnapshot,
} from '../utils/offlineDb';

const DEMO_STORAGE_KEY = 'synapticore_demo_workspace_v1';
const THEME_STORAGE_KEY = 'synapticore_theme_v1';
const DEMO_UID = 'demo_student_01';
const OFFLINE_PDF_CACHE_NAME = 'synapticore-offline-pdfs-v1';

function makeSafeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function omitUndefined<T extends object>(obj: T): T {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      clean[k] = v;
    }
  }
  return clean as T;
}

interface AuthResult {
  ok: boolean;
  error?: string;
}

export interface PyqAiRecommendationSet {
  examName: string;
  subjectName: string;
  topicName: string;
  reason: string;
  targetQuestionCount: number;
}

export interface PyqAiRecommendationsResponse {
  coachSummary: string;
  weakTopics: string[];
  revisionTopics: string[];
  recommendedPracticeSets: PyqAiRecommendationSet[];
}

interface StudyContextValue {
  mode: 'loading' | 'unauthenticated' | 'firebase' | 'demo';
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  exams: Exam[];
  subjects: Subject[];
  topics: Topic[];
  tasks: StudyTask[];
  materials: StudyMaterial[];
  pyqSources: PyqSource[];
  pyqQuestions: PyqQuestion[];
  quizzes: Quiz[];
  quizAttempts: QuizAttempt[];
  performanceRecords: PerformanceRecord[];
  notifications: AppNotification[];
  doubtMessages: DoubtMessage[];
  flashcardDecks: FlashcardDeck[];
  isOnline: boolean;
  swStatus: 'idle' | 'ready' | 'offline-ready' | 'unsupported';
  cachedMaterialIds: string[];
  cachedQuizIds: string[];
  pendingSyncCount: number;
  isDoubtDrawerOpen: boolean;
  doubtSeed: DoubtSeedContext | null;
  openDoubtDrawer: (seed?: DoubtSeedContext) => void;
  closeDoubtDrawer: () => void;
  clearDoubtSeed: () => void;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => Promise<void>;
  // Auth actions
  signInWithGoogle: () => Promise<AuthResult>;
  signInWithEmail: (email: string, password: string) => Promise<AuthResult>;
  registerWithEmail: (fullName: string, email: string, password: string) => Promise<AuthResult>;
  enterDemoMode: () => void;
  resetDemoData: () => void;
  logout: () => Promise<void>;
  updateUserProfile: (patch: {
    fullName?: string;
    dailyStudyHours?: number;
    preferredStudyTime?: PreferredStudyTime;
    notificationsEnabled?: boolean;
  }) => Promise<void>;
  changePassword: (newPassword: string) => Promise<AuthResult>;
  loadSampleDataForAccount: () => Promise<void>;
  // CRUD
  addExam: (input: Omit<Exam, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<Exam>;
  updateExam: (id: string, patch: Partial<Exam>) => Promise<void>;
  deleteExam: (id: string) => Promise<void>;
  addSubject: (input: Omit<Subject, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<Subject>;
  updateSubject: (id: string, patch: Partial<Subject>) => Promise<void>;
  deleteSubject: (id: string) => Promise<void>;
  addTopic: (input: Omit<Topic, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<Topic>;
  toggleTopicCompleted: (topic: Topic) => Promise<void>;
  deleteTopic: (id: string) => Promise<void>;
  addTask: (input: Omit<StudyTask, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<StudyTask>;
  updateTask: (id: string, patch: Partial<StudyTask>) => Promise<void>;
  toggleTaskStatus: (task: StudyTask) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  generateAndSaveSchedule: (params: {
    examId: string;
    dailyStudyHours: number;
    preferredStudyTime: PreferredStudyTime;
    startDateIso: string;
  }) => Promise<StudyTask[]>;
  uploadMaterialPdf: (params: {
    file: File;
    title: string;
    description: string;
    subjectId?: string;
  }) => Promise<StudyMaterial>;
  deleteMaterial: (material: StudyMaterial) => Promise<void>;
  getAuthHeaders: () => Promise<Record<string, string>>;
  downloadMaterialPdf: (material: StudyMaterial) => Promise<void>;
  generateQuizFromMaterial: (params: {
    material: StudyMaterial;
    difficulty: QuizDifficulty;
    questionCount: number;
    timeLimitMinutes: number;
    title?: string;
  }) => Promise<Quiz>;
  uploadPyqPdf: (params: {
    file: File;
    examName: string;
    subjectName: string;
    topicName?: string;
    examYear?: number | null;
  }) => Promise<{ source: PyqSource; extractedCount: number }>;
  deletePyqSource: (source: PyqSource) => Promise<void>;
  generatePyqQuizSession: (params: {
    examName: string;
    subjectName: string;
    topicName: string;
    years: number[];
    difficulty: QuizDifficulty;
    questionCount: number;
    timeLimitMinutes: number;
    supplementWithAi: boolean;
    negativeMarkingEnabled?: boolean;
    negativeMarkPerWrong?: number;
  }) => Promise<Quiz>;
  saveQuizSession: (quiz: Quiz) => Promise<Quiz>;
  fetchPyqAiRecommendations: () => Promise<PyqAiRecommendationsResponse>;
  saveQuizAttempt: (attempt: QuizAttempt) => Promise<void>;
  askDoubt: (params: {
    message: string;
    subjectName?: string;
    examName?: string;
    contextLabel?: string;
    materialId?: string;
    imageAttachment?: { mimeType: string; dataBase64: string };
    onChunk?: (accumulatedText: string) => void;
  }) => Promise<DoubtMessage>;
  clearDoubtHistory: () => Promise<void>;
  generateFlashcardsFromMaterial: (params: {
    material: StudyMaterial;
    cardCount: number;
    focusMode: FlashcardFocusMode;
    title?: string;
  }) => Promise<FlashcardDeck>;
  recordFlashcardDecision: (
    deck: FlashcardDeck,
    cardId: string,
    decision: 'mastered' | 'review',
  ) => Promise<void>;
  resetFlashcardDeckProgress: (deck: FlashcardDeck) => Promise<void>;
  deleteFlashcardDeck: (deckId: string) => Promise<void>;
  cacheMaterialOffline: (material: StudyMaterial) => Promise<void>;
  removeMaterialOffline: (materialId: string) => Promise<void>;
  cacheQuizOffline: (quiz: Quiz) => Promise<void>;
  removeQuizOffline: (quizId: string) => Promise<void>;
  syncOfflineQueue: () => Promise<number>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
}

const StudyContext = createContext<StudyContextValue | null>(null);

export function useStudy() {
  const ctx = useContext(StudyContext);
  if (!ctx) {
    throw new Error('useStudy must be used within StudyProvider');
  }
  return ctx;
}

function readDemoWorkspace(): StudyWorkspaceData {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StudyWorkspaceData>;
      const fallback = createSeedWorkspaceData(DEMO_UID);
      return {
        ...fallback,
        ...parsed,
        pyqSources: Array.isArray(parsed.pyqSources) ? parsed.pyqSources : fallback.pyqSources,
        pyqQuestions: Array.isArray(parsed.pyqQuestions)
          ? parsed.pyqQuestions
          : fallback.pyqQuestions,
        performanceRecords: Array.isArray(parsed.performanceRecords)
          ? parsed.performanceRecords
          : (Array.isArray(parsed.quizAttempts) ? parsed.quizAttempts : fallback.quizAttempts).map(
              (a) => buildPerformanceRecordFromAttempt(a),
            ),
        doubtMessages: Array.isArray(parsed.doubtMessages)
          ? parsed.doubtMessages
          : fallback.doubtMessages,
        flashcardDecks: Array.isArray(parsed.flashcardDecks)
          ? parsed.flashcardDecks
          : fallback.flashcardDecks,
      };
    }
  } catch {
    // ignore storage read failure
  }
  const seed = createSeedWorkspaceData(DEMO_UID);
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(seed));
  } catch {
    // ignore storage write failure
  }
  return seed;
}

export const StudyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setMode] = useState<'loading' | 'unauthenticated' | 'firebase' | 'demo'>('loading');
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [exams, setExams] = useState<Exam[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [materials, setMaterials] = useState<StudyMaterial[]>([]);
  const [pyqSources, setPyqSources] = useState<PyqSource[]>([]);
  const [pyqQuestions, setPyqQuestions] = useState<PyqQuestion[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [quizAttempts, setQuizAttempts] = useState<QuizAttempt[]>([]);
  const [performanceRecords, setPerformanceRecords] = useState<PerformanceRecord[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [doubtMessages, setDoubtMessages] = useState<DoubtMessage[]>([]);
  const [flashcardDecks, setFlashcardDecks] = useState<FlashcardDeck[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [swStatus, setSwStatus] = useState<'idle' | 'ready' | 'offline-ready' | 'unsupported'>('idle');
  const [cachedMaterialIds, setCachedMaterialIds] = useState<string[]>([]);
  const [cachedQuizIds, setCachedQuizIds] = useState<string[]>([]);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const [isDoubtDrawerOpen, setIsDoubtDrawerOpen] = useState(false);
  const [doubtSeed, setDoubtSeed] = useState<DoubtSeedContext | null>(null);

  const [theme, setThemeState] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore
    }
    return 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const applyDemoData = useCallback((data: StudyWorkspaceData) => {
    setProfile(data.profile);
    setExams(data.exams);
    setSubjects(data.subjects);
    setTopics(data.topics);
    setTasks(data.tasks);
    setMaterials(data.materials);
    setPyqSources(data.pyqSources || []);
    setPyqQuestions(data.pyqQuestions || []);
    setQuizzes(data.quizzes);
    setQuizAttempts(data.quizAttempts);
    setPerformanceRecords(data.performanceRecords || []);
    setNotifications(data.notifications);
    setDoubtMessages(data.doubtMessages || []);
    setFlashcardDecks(data.flashcardDecks || []);
  }, []);

  const persistDemoPatch = useCallback(
    (updater: (prev: StudyWorkspaceData) => StudyWorkspaceData) => {
      const current = readDemoWorkspace();
      const next = updater(current);
      try {
        localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      applyDemoData(next);
    },
    [applyDemoData],
  );

  const enterDemoMode = useCallback(() => {
    const data = readDemoWorkspace();
    applyDemoData(data);
    setMode('demo');
  }, [applyDemoData]);

  const resetDemoData = useCallback(() => {
    const seed = createSeedWorkspaceData(DEMO_UID);
    try {
      localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(seed));
    } catch {
      // ignore
    }
    applyDemoData(seed);
  }, [applyDemoData]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void enableNetwork(db).catch(() => {});
    };
    const handleOffline = () => {
      setIsOnline(false);
      void disableNetwork(db).catch(() => {});
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      void disableNetwork(db).catch(() => {});
    }

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      try {
        registerSW({
          immediate: true,
          onRegisteredSW: () => {
            setSwStatus((prev) => (prev === 'offline-ready' ? 'offline-ready' : 'ready'));
          },
          onOfflineReady: () => {
            setSwStatus('offline-ready');
          },
          onRegisterError: () => {
            setSwStatus('unsupported');
          },
        });
      } catch {
        setSwStatus('unsupported');
      }
    } else {
      setSwStatus('unsupported');
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shouldAutostart = params.get('autostart') === '1';

    let unsubscribers: Array<() => void> = [];
    const clearListeners = () => {
      unsubscribers.forEach((u) => u());
      unsubscribers = [];
    };

    const hydrateFromOfflineSnapshot = async (uid: string, fallbackUser?: FirebaseUser) => {
      const snap = await loadWorkspaceSnapshot(uid);
      if (snap) {
        if (snap.profile) {
          setProfile(snap.profile);
          if (snap.profile.preferredTheme === 'dark' || snap.profile.preferredTheme === 'light') {
            setThemeState(snap.profile.preferredTheme);
          }
        } else if (fallbackUser) {
          const nowIso = new Date().toISOString();
          setProfile({
            uid,
            fullName: fallbackUser.displayName || fallbackUser.email?.split('@')[0] || 'Student',
            email: fallbackUser.email || `${uid}@student.local`,
            preferredTheme: theme,
            dailyStudyHours: 4,
            preferredStudyTime: 'evening',
            notificationsEnabled: true,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }
        setExams(snap.exams || []);
        setSubjects(snap.subjects || []);
        setTopics(snap.topics || []);
        setTasks(snap.tasks || []);
        setMaterials(snap.materials || []);
        setPyqSources(snap.pyqSources || []);
        setPyqQuestions(snap.pyqQuestions || []);
        setQuizzes(snap.quizzes || []);
        setQuizAttempts(snap.quizAttempts || []);
        setPerformanceRecords(snap.performanceRecords || []);
        setNotifications(snap.notifications || []);
        setDoubtMessages(snap.doubtMessages || []);
        setFlashcardDecks(snap.flashcardDecks || []);
      }

      const [offlineMats, offlineQuizzes, syncOps] = await Promise.all([
        listOfflineMaterialsForUser(uid),
        listOfflineQuizzesForUser(uid),
        listPendingSyncOps(uid),
      ]);
      if (offlineMats.length > 0) {
        setMaterials((prev) =>
          mergeOfflineCachedItems(
            prev,
            offlineMats.map((entry) => entry.material),
          ),
        );
      }
      if (offlineQuizzes.length > 0) {
        setQuizzes((prev) =>
          mergeOfflineCachedItems(
            prev,
            offlineQuizzes.map((entry) => entry.quiz),
          ),
        );
      }
      setCachedMaterialIds(offlineMats.map((m) => m.id));
      setCachedQuizIds(offlineQuizzes.map((q) => q.id));
      setPendingSyncCount(syncOps.length);
      return Boolean(snap || offlineMats.length > 0 || offlineQuizzes.length > 0);
    };

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      clearListeners();
      setFirebaseUser(user);

      if (!user) {
        if (shouldAutostart) {
          const data = readDemoWorkspace();
          applyDemoData(data);
          setMode('demo');
        } else {
          setMode((prev) => (prev === 'demo' ? 'demo' : 'unauthenticated'));
        }
        return;
      }

      if (typeof navigator === 'undefined' || navigator.onLine) {
        void testFirestoreConnection();
      }

      const uid = user.uid;
      await hydrateFromOfflineSnapshot(uid, user);

      const userDocRef = doc(db, 'users', uid);

      try {
        const snap = await getDoc(userDocRef);
        const nowIso = new Date().toISOString();
        if (!snap.exists()) {
          const newProfile: UserProfile = {
            uid,
            fullName: user.displayName || user.email?.split('@')[0] || 'Student',
            email: user.email || `${uid}@student.local`,
            preferredTheme: theme,
            dailyStudyHours: 4,
            preferredStudyTime: 'evening',
            notificationsEnabled: true,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          await setDoc(userDocRef, newProfile);
          setProfile(newProfile);
        } else {
          const existing = snap.data() as UserProfile;
          setProfile(existing);
          if (existing.preferredTheme === 'dark' || existing.preferredTheme === 'light') {
            setThemeState(existing.preferredTheme);
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!navigator.onLine || /offline|unavailable|network/i.test(msg)) {
          // Offline fallback already hydrated from IndexedDB above
        } else {
          handleFirestoreError(err, OperationType.GET, `users/${uid}`);
        }
      }

      const attach = <T,>(
        colName: string,
        setter: React.Dispatch<React.SetStateAction<T[]>>,
      ) => {
        const path = `users/${uid}/${colName}`;
        const q = query(collection(db, path), where('userId', '==', uid));
        const unsub = onSnapshot(
          q,
          (snapshot) => {
            setter(snapshot.docs.map((d) => d.data() as T));
          },
          (error) => {
            const msg = error instanceof Error ? error.message : String(error);
            if (!navigator.onLine || /offline|unavailable/i.test(msg)) {
              return;
            }
            handleFirestoreError(error, OperationType.LIST, path);
          },
        );
        unsubscribers.push(unsub);
      };

      attach<Exam>('exams', setExams);
      attach<Subject>('subjects', setSubjects);
      attach<Topic>('topics', setTopics);
      attach<StudyTask>('tasks', setTasks);
      attach<StudyMaterial>('materials', setMaterials);
      attach<PyqSource>('pyqSources', setPyqSources);
      attach<PyqQuestion>('pyqQuestions', setPyqQuestions);
      attach<Quiz>('quizzes', setQuizzes);
      attach<QuizAttempt>('quizAttempts', setQuizAttempts);
      attach<PerformanceRecord>('performanceRecords', setPerformanceRecords);
      attach<AppNotification>('notifications', setNotifications);
      attach<DoubtMessage>('doubtMessages', setDoubtMessages);
      attach<FlashcardDeck>('flashcardDecks', setFlashcardDecks);

      setMode('firebase');
    });

    return () => {
      clearListeners();
      unsubAuth();
    };
  }, [applyDemoData]); // eslint-disable-line react-hooks/exhaustive-deps

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    if (mode === 'firebase' && firebaseUser) {
      const token = await firebaseUser.getIdToken();
      return { Authorization: `Bearer ${token}` };
    }
    return { 'x-demo-workspace': DEMO_UID };
  }, [mode, firebaseUser]);

  const setTheme = useCallback(
    async (nextTheme: ThemeMode) => {
      setThemeState(nextTheme);
      if (mode === 'firebase' && firebaseUser && profile) {
        const nowIso = new Date().toISOString();
        const path = `users/${firebaseUser.uid}`;
        try {
          await updateDoc(doc(db, path), {
            preferredTheme: nextTheme,
            updatedAt: nowIso,
          });
          setProfile((p) => (p ? { ...p, preferredTheme: nextTheme, updatedAt: nowIso } : p));
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      } else if (mode === 'demo') {
        persistDemoPatch((prev) => ({
          ...prev,
          profile: { ...prev.profile, preferredTheme: nextTheme, updatedAt: new Date().toISOString() },
        }));
      }
    },
    [mode, firebaseUser, profile, persistDemoPatch],
  );

  const signInWithGoogle = useCallback(async (): Promise<AuthResult> => {
    try {
      await signInWithPopup(auth, googleAuthProvider);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      return { ok: false, error: msg };
    }
  }, []);

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<AuthResult> => {
      try {
        await signInWithEmailAndPassword(auth, email.trim(), password);
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Sign-in failed.';
        if (msg.includes('operation-not-allowed')) {
          return {
            ok: false,
            error:
              'Email/Password sign-in is not yet enabled in Firebase Console (Authentication -> Sign-in method). Use "Continue with Google" or "Interactive Student Demo" below.',
          };
        }
        return { ok: false, error: msg };
      }
    },
    [],
  );

  const registerWithEmail = useCallback(
    async (fullName: string, email: string, password: string): Promise<AuthResult> => {
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateFirebaseProfile(cred.user, { displayName: fullName.trim() });
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Registration failed.';
        if (msg.includes('operation-not-allowed')) {
          return {
            ok: false,
            error:
              'Email/Password registration is not yet enabled in Firebase Console (Authentication -> Sign-in method). Use "Continue with Google" or "Interactive Student Demo" below.',
          };
        }
        return { ok: false, error: msg };
      }
    },
    [],
  );

  const logout = useCallback(async () => {
    if (mode === 'firebase') {
      await signOut(auth);
    }
    setProfile(null);
    setExams([]);
    setSubjects([]);
    setTopics([]);
    setTasks([]);
    setMaterials([]);
    setPyqSources([]);
    setPyqQuestions([]);
    setQuizzes([]);
    setQuizAttempts([]);
    setPerformanceRecords([]);
    setNotifications([]);
    setDoubtMessages([]);
    setFlashcardDecks([]);
    setIsDoubtDrawerOpen(false);
    setDoubtSeed(null);
    setMode('unauthenticated');
  }, [mode]);

  const updateUserProfile = useCallback(
    async (patch: {
      fullName?: string;
      dailyStudyHours?: number;
      preferredStudyTime?: PreferredStudyTime;
      notificationsEnabled?: boolean;
    }) => {
      const nowIso = new Date().toISOString();
      if (mode === 'firebase' && firebaseUser && profile) {
        const path = `users/${firebaseUser.uid}`;
        try {
          const payload = omitUndefined({
            ...patch,
            updatedAt: nowIso,
          });
          await updateDoc(doc(db, path), payload);
          setProfile((p) => (p ? { ...p, ...payload } : p));
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      } else if (mode === 'demo') {
        persistDemoPatch((prev) => ({
          ...prev,
          profile: { ...prev.profile, ...patch, updatedAt: nowIso },
        }));
      }
    },
    [mode, firebaseUser, profile, persistDemoPatch],
  );

  const changePassword = useCallback(
    async (newPassword: string): Promise<AuthResult> => {
      if (mode !== 'firebase' || !firebaseUser) {
        return {
          ok: false,
          error: 'Password updates apply to authenticated Firebase Email/Password accounts.',
        };
      }
      try {
        await updatePassword(firebaseUser, newPassword);
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Re-authentication may be required before changing your password.',
        };
      }
    },
    [mode, firebaseUser],
  );

  const loadSampleDataForAccount = useCallback(async () => {
    if (mode !== 'firebase' || !firebaseUser) return;
    const uid = firebaseUser.uid;
    const seed = createSeedWorkspaceData(
      uid,
      profile?.fullName || firebaseUser.displayName || 'Student',
      profile?.email || firebaseUser.email || 'student@university.edu',
    );
    const batch = writeBatch(db);
    for (const e of seed.exams) {
      batch.set(doc(db, `users/${uid}/exams`, e.id), e);
    }
    for (const s of seed.subjects) {
      batch.set(doc(db, `users/${uid}/subjects`, s.id), s);
    }
    for (const t of seed.topics) {
      batch.set(doc(db, `users/${uid}/topics`, t.id), t);
    }
    for (const tk of seed.tasks) {
      batch.set(doc(db, `users/${uid}/tasks`, tk.id), tk);
    }
    for (const m of seed.materials) {
      batch.set(doc(db, `users/${uid}/materials`, m.id), m);
    }
    for (const q of seed.quizzes) {
      batch.set(doc(db, `users/${uid}/quizzes`, q.id), q);
    }
    for (const a of seed.quizAttempts) {
      batch.set(doc(db, `users/${uid}/quizAttempts`, a.id), omitUndefined(a));
    }
    for (const pr of seed.performanceRecords) {
      batch.set(doc(db, `users/${uid}/performanceRecords`, pr.id), omitUndefined(pr));
    }
    for (const n of seed.notifications) {
      batch.set(doc(db, `users/${uid}/notifications`, n.id), n);
    }
    for (const dm of seed.doubtMessages) {
      batch.set(doc(db, `users/${uid}/doubtMessages`, dm.id), omitUndefined(dm));
    }
    for (const fcd of seed.flashcardDecks) {
      batch.set(doc(db, `users/${uid}/flashcardDecks`, fcd.id), omitUndefined(fcd));
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
    }
  }, [mode, firebaseUser, profile]);

  const activeUid = mode === 'firebase' && firebaseUser ? firebaseUser.uid : DEMO_UID;

  // --- Exams CRUD ---
  const addExam = useCallback(
    async (input: Omit<Exam, 'id' | 'userId' | 'createdAt' | 'updatedAt'>): Promise<Exam> => {
      const nowIso = new Date().toISOString();
      const record: Exam = omitUndefined({
        ...input,
        id: makeSafeId('ex'),
        userId: activeUid,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      if (mode === 'firebase') {
        const path = `users/${activeUid}/exams/${record.id}`;
        try {
          await setDoc(doc(db, path), record);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      } else {
        persistDemoPatch((prev) => ({ ...prev, exams: [record, ...prev.exams] }));
      }
      return record;
    },
    [activeUid, mode, persistDemoPatch],
  );

  const updateExam = useCallback(
    async (id: string, patch: Partial<Exam>) => {
      const nowIso = new Date().toISOString();
      if (mode === 'firebase') {
        const path = `users/${activeUid}/exams/${id}`;
        try {
          await updateDoc(doc(db, path), omitUndefined({ ...patch, updatedAt: nowIso }));
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      } else {
        persistDemoPatch((prev) => ({
          ...prev,
          exams: prev.exams.map((e) => (e.id === id ? { ...e, ...patch, updatedAt: nowIso } : e)),
        }));
      }
    },
    [activeUid, mode, persistDemoPatch],
  );

  const deleteExam = useCallback(
    async (id: string) => {
      if (mode === 'firebase') {
        const path = `users/${activeUid}/exams/${id}`;
        try {
          await deleteDoc(doc(db, path));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, path);
        }
      } else {
        persistDemoPatch((prev) => ({
          ...prev,
          exams: prev.exams.filter((e) => e.id !== id),
        }));
      }
    },
    [activeUid, mode, persistDemoPatch],
  );

  // --- Subjects CRUD ---
  const addSubject = useCallback(
    async (input: Omit<Subject, 'id' | 'userId' | 'createdAt' | 'updatedAt'>): Promise<Subject> => {
      const nowIso = new Date().toISOString();
      const record: Subject = omitUndefined({
        ...input,
        id: makeSafeId('sub'),
        userId: activeUid,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      if (mode === 'firebase') {
        const path = `users/${activeUid}/subjects/${record.id}`;
        try {
          await setDoc(doc(db, path), record);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      } else {
        persistDemoPatch((prev) => ({ ...prev, subjects: [...prev.subjects, record] }));
      }
      return record;
    },
    [activeUid, mode, persistDemoPatch],
  );

  const updateSubject = useCallback(
    async (id: string, patch: Partial<Subject>) => {
      const nowIso = new Date().toISOString();
      if (mode === 'firebase') {
        const path = `users/${activeUid}/subjects/${id}`;
        try {
          await updateDoc(doc(db, path), omitUndefined({ ...patch, updatedAt: nowIso }));
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      } else {
        persistDemoPatch((prev) => ({
          ...prev,
          subjects: prev.subjects.map((s) => (s.id === id ? { ...s, ...patch, updatedAt: nowIso } : s)),
        }));
      }
    },
    [activeUid, mode, persistDemoPatch],
  );

  const deleteSubject = useCallback(
    async (id: string) => {
      if (mode === 'firebase') {
        const path = `users/${activeUid}/subjects/${id}`;
        try {
          await deleteDoc(doc(db, path));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, path);
        }
      } else {
        persistDemoPatch((prev) => ({
          ...prev,
          subjects: prev.subjects.filter((s) => s.id !== id),
          topics: prev.topics.filter((t) => t.subjectId !== id),
        }));
      }
    },
    [activeUid, mode, persistDemoPatch],
  );

  // --- Topics CRUD ---
  const addTopic = useCallback(
    async (input: Omit<Topic, 'id' | 'userId' | 'createdAt' | 'updatedAt'>): Promise<Topic> => {
      const nowIso = new Date().toISOString();
      const record: Topic = omitUndefined({
        ...input,
        id: makeSafeId('top'),
        userId: activeUid,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      if (mode === 'firebase') {
        const path = `users/${activeUid}/topics/${record.id}`;
        try {
          await setDoc(doc(db, path), record);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      } else {
        persistDemoPatch((prev) => ({ ...prev, topics: [...prev.topics, record] }));
      }
      return record;
    },
    [activeUid, mode, persistDemoPatch],
  );

  const toggleTopicCompleted = useCallback(
    async (topic: Topic) => {
      const nowIso = new Date().toISOString();
      const completed = !topic.completed;
      const patch: Partial<Topic> = completed
        ? { completed: true, completedAt: nowIso, updatedAt: nowIso }
        : { completed: false, updatedAt: nowIso };
      if (mode === 'firebase') {
        const path = `users/${activeUid}/topics/${topic.id}`;
        try {
          await updateDoc(doc(db, path), patch);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      } else {
        persistDemoPatch((prev) => ({
          ...prev,
          topics: prev.topics.map((t) => (t.id === topic.id ? { ...t, ...patch } : t)),
        }));
      }
    },
    [activeUid, mode, persistDemoPatch],
  );

  const deleteTopic = useCallback(
    async (id: string) => {
      if (mode === 'firebase') {
        const path = `users/${activeUid}/topics/${id}`;
        try {
          await deleteDoc(doc(db, path));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, path);
        }
      } else {
        persistDemoPatch((prev) => ({
          ...prev,
          topics: prev.topics.filter((t) => t.id !== id),
        }));
      }
    },
    [activeUid, mode, persistDemoPatch],
  );

  // --- Tasks CRUD ---
  const addTask = useCallback(
    async (input: Omit<StudyTask, 'id' | 'userId' | 'createdAt' | 'updatedAt'>): Promise<StudyTask> => {
      const nowIso = new Date().toISOString();
      const record: StudyTask = omitUndefined({
        ...input,
        id: makeSafeId('tsk'),
        userId: activeUid,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      if (mode === 'firebase') {
        const path = `users/${activeUid}/tasks/${record.id}`;
        try {
          await setDoc(doc(db, path), record);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      } else {
        persistDemoPatch((prev) => ({ ...prev, tasks: [record, ...prev.tasks] }));
      }
      return record;
    },
    [activeUid, mode, persistDemoPatch],
  );

  const updateTask = useCallback(
    async (id: string, patch: Partial<StudyTask>) => {
      const nowIso = new Date().toISOString();
      if (mode === 'firebase') {
        const path = `users/${activeUid}/tasks/${id}`;
        try {
          await updateDoc(doc(db, path), omitUndefined({ ...patch, updatedAt: nowIso }));
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      } else {
        persistDemoPatch((prev) => ({
          ...prev,
          tasks: prev.tasks.map((t) => (t.id === id ? { ...t, ...patch, updatedAt: nowIso } : t)),
        }));
      }
    },
    [activeUid, mode, persistDemoPatch],
  );

  const toggleTaskStatus = useCallback(
    async (task: StudyTask) => {
      const nextStatus = task.status === 'completed' ? 'pending' : 'completed';
      await updateTask(task.id, { status: nextStatus });
    },
    [updateTask],
  );

  const deleteTask = useCallback(
    async (id: string) => {
      if (mode === 'firebase') {
        const path = `users/${activeUid}/tasks/${id}`;
        try {
          await deleteDoc(doc(db, path));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, path);
        }
      } else {
        persistDemoPatch((prev) => ({
          ...prev,
          tasks: prev.tasks.filter((t) => t.id !== id),
        }));
      }
    },
    [activeUid, mode, persistDemoPatch],
  );

  const generateAndSaveSchedule = useCallback(
    async (params: {
      examId: string;
      dailyStudyHours: number;
      preferredStudyTime: PreferredStudyTime;
      startDateIso: string;
    }): Promise<StudyTask[]> => {
      const exam = exams.find((e) => e.id === params.examId);
      if (!exam) return [];
      const generated = generateStudySchedule({
        userId: activeUid,
        exam,
        subjects,
        topics,
        existingTasks: tasks,
        dailyStudyHours: params.dailyStudyHours,
        preferredStudyTime: params.preferredStudyTime,
        startDateIso: params.startDateIso || formatIsoDate(new Date()),
      });

      if (generated.length === 0) return [];

      if (mode === 'firebase') {
        const batch = writeBatch(db);
        for (const t of generated) {
          batch.set(doc(db, `users/${activeUid}/tasks`, t.id), omitUndefined(t));
        }
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${activeUid}/tasks`);
        }
      } else {
        persistDemoPatch((prev) => ({
          ...prev,
          tasks: [...generated, ...prev.tasks],
        }));
      }
      return generated;
    },
    [activeUid, exams, mode, persistDemoPatch, subjects, tasks, topics],
  );

  // --- Materials & PDF Upload ---
  const uploadMaterialPdf = useCallback(
    async (params: {
      file: File;
      title: string;
      description: string;
      subjectId?: string;
    }): Promise<StudyMaterial> => {
      const headers = await getAuthHeaders();
      const formData = new FormData();
      formData.append('file', params.file);

      const res = await fetch('/api/materials/upload', {
        method: 'POST',
        headers,
        body: formData,
      });

      const body = (await res.json()) as {
        error?: string;
        serverFileId?: string;
        fileName?: string;
        fileSizeBytes?: number;
        pageCount?: number;
        extractedTextPreview?: string;
      };

      if (!res.ok || !body.serverFileId) {
        throw new Error(body.error || 'Failed to upload PDF study material.');
      }

      const subject = subjects.find((s) => s.id === params.subjectId);
      const nowIso = new Date().toISOString();
      const record: StudyMaterial = omitUndefined({
        id: makeSafeId('mat'),
        userId: activeUid,
        ...(subject ? { subjectId: subject.id, subjectName: subject.name } : {}),
        title: params.title.trim(),
        ...(params.description.trim() ? { description: params.description.trim() } : {}),
        fileName: body.fileName || params.file.name,
        fileSizeBytes: body.fileSizeBytes || params.file.size,
        pageCount: body.pageCount || 1,
        extractedTextPreview: body.extractedTextPreview || '',
        serverFileId: body.serverFileId,
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      if (mode === 'firebase') {
        const path = `users/${activeUid}/materials/${record.id}`;
        try {
          await setDoc(doc(db, path), record);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      } else {
        persistDemoPatch((prev) => ({ ...prev, materials: [record, ...prev.materials] }));
      }

      // Immediately store the uploaded PDF blob + extracted text in IndexedDB for offline access
      await putOfflineMaterial(
        buildOfflineMaterialEntry({
          userId: activeUid,
          material: record,
          pdfBlob: params.file,
          textContent: record.extractedTextPreview || '',
        }),
      );
      setCachedMaterialIds((prev) => (prev.includes(record.id) ? prev : [...prev, record.id]));

      return record;
    },
    [activeUid, getAuthHeaders, mode, persistDemoPatch, subjects],
  );

  const deleteMaterial = useCallback(
    async (material: StudyMaterial) => {
      if (material.serverFileId && isOnline) {
        try {
          const headers = await getAuthHeaders();
          await fetch(`/api/materials/${material.serverFileId}`, {
            method: 'DELETE',
            headers,
          });
        } catch {
          // non-blocking cleanup
        }
      }
      await deleteOfflineMaterial(material.id);
      setCachedMaterialIds((prev) => prev.filter((id) => id !== material.id));

      if (mode === 'firebase') {
        const path = `users/${activeUid}/materials/${material.id}`;
        try {
          await deleteDoc(doc(db, path));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, path);
        }
      } else {
        persistDemoPatch((prev) => ({
          ...prev,
          materials: prev.materials.filter((m) => m.id !== material.id),
        }));
      }
    },
    [activeUid, getAuthHeaders, isOnline, mode, persistDemoPatch],
  );

  const cacheMaterialOffline = useCallback(
    async (material: StudyMaterial) => {
      let pdfBlob: Blob | undefined;
      if (material.serverFileId && navigator.onLine) {
        const headers = await getAuthHeaders();
        const url = `/api/materials/${material.serverFileId}/download?name=${encodeURIComponent(material.fileName)}`;
        const res = await fetch(url, { headers });
        if (res.ok) {
          pdfBlob = await res.blob();
          if (typeof caches !== 'undefined') {
            try {
              const cache = await caches.open(OFFLINE_PDF_CACHE_NAME);
              await cache.put(
                new Request(`/offline-materials/${material.id}`),
                new Response(pdfBlob, {
                  headers: { 'Content-Type': 'application/pdf' },
                }),
              );
            } catch {
              // ignore CacheStorage quota/availability errors
            }
          }
        }
      }

      await putOfflineMaterial(
        buildOfflineMaterialEntry({
          userId: activeUid,
          material,
          pdfBlob,
          textContent: material.extractedTextPreview || '',
        }),
      );
      setCachedMaterialIds((prev) => (prev.includes(material.id) ? prev : [...prev, material.id]));
    },
    [activeUid, getAuthHeaders],
  );

  const removeMaterialOffline = useCallback(async (materialId: string) => {
    await deleteOfflineMaterial(materialId);
    if (typeof caches !== 'undefined') {
      try {
        const cache = await caches.open(OFFLINE_PDF_CACHE_NAME);
        await cache.delete(`/offline-materials/${materialId}`);
      } catch {
        // ignore
      }
    }
    setCachedMaterialIds((prev) => prev.filter((id) => id !== materialId));
  }, []);

  const downloadMaterialPdf = useCallback(
    async (material: StudyMaterial) => {
      const triggerBlobDownload = (blob: Blob, fileName: string) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
      };

      const cached = await getOfflineMaterial(material.id);

      if (!material.serverFileId) {
        const text =
          cached?.textContent ||
          material.extractedTextPreview ||
          '';
        const blob = new Blob(
          [`${material.title}\n\nSubject: ${material.subjectName || 'General'}\n\n${text}`],
          { type: 'text/plain;charset=utf-8' },
        );
        triggerBlobDownload(blob, `${material.fileName.replace(/\.pdf$/i, '')}_notes.txt`);
        return;
      }

      if (cached?.pdfBlob && !navigator.onLine) {
        triggerBlobDownload(cached.pdfBlob, material.fileName);
        return;
      }

      try {
        const headers = await getAuthHeaders();
        const res = await fetch(
          `/api/materials/${material.serverFileId}/download?name=${encodeURIComponent(material.fileName)}`,
          { headers },
        );
        if (!res.ok) {
          throw new Error('Could not download the uploaded PDF.');
        }
        const blob = await res.blob();
        await putOfflineMaterial(
          buildOfflineMaterialEntry({
            userId: activeUid,
            material,
            pdfBlob: blob,
            textContent: material.extractedTextPreview || '',
          }),
        );
        setCachedMaterialIds((prev) => (prev.includes(material.id) ? prev : [...prev, material.id]));
        triggerBlobDownload(blob, material.fileName);
      } catch (err) {
        if (cached?.pdfBlob) {
          triggerBlobDownload(cached.pdfBlob, material.fileName);
          return;
        }
        if (cached?.textContent || material.extractedTextPreview) {
          const textBlob = new Blob(
            [
              `${material.title}\n\nSubject: ${material.subjectName || 'General'}\n\n${cached?.textContent || material.extractedTextPreview || ''}`,
            ],
            { type: 'text/plain;charset=utf-8' },
          );
          triggerBlobDownload(textBlob, `${material.fileName.replace(/\.pdf$/i, '')}_offline.txt`);
          return;
        }
        throw err instanceof Error
          ? err
          : new Error('Unable to download PDF while offline.');
      }
    },
    [activeUid, getAuthHeaders],
  );

  // --- Quizzes & Attempts ---
  const generateQuizFromMaterial = useCallback(
    async (params: {
      material: StudyMaterial;
      difficulty: QuizDifficulty;
      questionCount: number;
      timeLimitMinutes: number;
      title?: string;
    }): Promise<Quiz> => {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/quizzes/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({
          serverFileId: params.material.serverFileId,
          extractedText: params.material.extractedTextPreview,
          materialTitle: params.material.title,
          subjectName: params.material.subjectName,
          difficulty: params.difficulty,
          questionCount: params.questionCount,
        }),
      });

      const body = (await res.json()) as {
        error?: string;
        questions?: Quiz['questions'];
      };

      if (!res.ok || !Array.isArray(body.questions) || body.questions.length === 0) {
        throw new Error(
          body.error || 'AI quiz generation failed. Please check your connection and retry.',
        );
      }

      const nowIso = new Date().toISOString();
      const quiz: Quiz = omitUndefined({
        id: makeSafeId('quiz'),
        userId: activeUid,
        materialId: params.material.id,
        materialTitle: params.material.title,
        ...(params.material.subjectId ? { subjectId: params.material.subjectId } : {}),
        ...(params.material.subjectName ? { subjectName: params.material.subjectName } : {}),
        title: params.title?.trim() || `${params.material.title} — Practice Quiz`,
        difficulty: params.difficulty,
        questionCount: body.questions.length,
        timeLimitMinutes: params.timeLimitMinutes,
        questions: body.questions,
        createdAt: nowIso,
      });

      if (mode === 'firebase') {
        const path = `users/${activeUid}/quizzes/${quiz.id}`;
        try {
          await setDoc(doc(db, path), quiz);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      } else {
        persistDemoPatch((prev) => ({ ...prev, quizzes: [quiz, ...prev.quizzes] }));
      }
      return quiz;
    },
    [activeUid, getAuthHeaders, mode, persistDemoPatch],
  );

  const saveQuizSession = useCallback(
    async (quiz: Quiz): Promise<Quiz> => {
      const cleanQuiz: Quiz = omitUndefined({
        ...quiz,
        userId: activeUid,
        ...(quiz.selectedYears && quiz.selectedYears.length > 0
          ? { selectedYears: quiz.selectedYears }
          : { selectedYears: undefined }),
      });

      await putOfflineQuiz(
        buildOfflineQuizEntry({
          userId: activeUid,
          quiz: cleanQuiz,
          isPinnedOffline: true,
        }),
      );
      setCachedQuizIds((prev) => (prev.includes(cleanQuiz.id) ? prev : [...prev, cleanQuiz.id]));

      if (mode === 'firebase') {
        if (!navigator.onLine) {
          setQuizzes((prev) => mergeOfflineCachedItems([cleanQuiz], prev));
          await enqueuePendingSyncOp({
            id: makeSafeId('sync_q'),
            userId: activeUid,
            kind: 'save_quiz',
            payload: cleanQuiz,
            createdAt: new Date().toISOString(),
          });
          setPendingSyncCount((c) => c + 1);
          return cleanQuiz;
        }
        const path = `users/${activeUid}/quizzes/${cleanQuiz.id}`;
        try {
          await setDoc(doc(db, path), cleanQuiz);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      } else {
        persistDemoPatch((prev) => ({
          ...prev,
          quizzes: [cleanQuiz, ...prev.quizzes],
        }));
      }
      return cleanQuiz;
    },
    [activeUid, mode, persistDemoPatch],
  );

  const cacheQuizOffline = useCallback(
    async (quiz: Quiz) => {
      const cleanQuiz: Quiz = omitUndefined({ ...quiz, userId: activeUid });
      await putOfflineQuiz(
        buildOfflineQuizEntry({
          userId: activeUid,
          quiz: cleanQuiz,
          isPinnedOffline: true,
        }),
      );
      setCachedQuizIds((prev) => (prev.includes(cleanQuiz.id) ? prev : [...prev, cleanQuiz.id]));
    },
    [activeUid],
  );

  const removeQuizOffline = useCallback(async (quizId: string) => {
    await deleteOfflineQuiz(quizId);
    setCachedQuizIds((prev) => prev.filter((id) => id !== quizId));
  }, []);

  const uploadPyqPdf = useCallback(
    async (params: {
      file: File;
      examName: string;
      subjectName: string;
      topicName?: string;
      examYear?: number | null;
    }): Promise<{ source: PyqSource; extractedCount: number }> => {
      const headers = await getAuthHeaders();
      const formData = new FormData();
      formData.append('file', params.file);
      formData.append('examName', params.examName);
      formData.append('subjectName', params.subjectName);
      if (params.topicName) formData.append('topicName', params.topicName);
      if (typeof params.examYear === 'number') {
        formData.append('examYear', String(params.examYear));
      }

      const res = await fetch('/api/pyq/extract-pdf', {
        method: 'POST',
        headers,
        body: formData,
      });

      const body = (await res.json()) as {
        error?: string;
        serverFileId?: string;
        fileName?: string;
        examName?: string;
        subjectName?: string;
        examYear?: number | null;
        questions?: Array<Omit<PyqQuestion, 'userId' | 'sourceId' | 'createdAt'>>;
      };

      if (!res.ok || !Array.isArray(body.questions) || body.questions.length === 0) {
        throw new Error(
          body.error || 'Could not extract previous-year questions from this PDF.',
        );
      }

      const nowIso = new Date().toISOString();
      const sourceId = makeSafeId('pyqsrc');
      const source: PyqSource = omitUndefined({
        id: sourceId,
        userId: activeUid,
        title: `${params.examName} ${params.subjectName}${typeof body.examYear === 'number' ? ` (${body.examYear})` : ''} — ${body.fileName || params.file.name}`.slice(0, 195),
        examName: body.examName || params.examName,
        subjectName: body.subjectName || params.subjectName,
        ...(typeof body.examYear === 'number' ? { examYear: body.examYear } : {}),
        sourceType: 'uploaded_pdf',
        fileName: body.fileName || params.file.name,
        ...(body.serverFileId ? { serverFileId: body.serverFileId } : {}),
        questionCount: body.questions.length,
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      const extractedQuestions: PyqQuestion[] = body.questions.map((q) =>
        omitUndefined({
          ...q,
          id: q.id || makeSafeId('pyqq'),
          userId: activeUid,
          sourceId,
          createdAt: nowIso,
        }),
      );

      if (mode === 'firebase') {
        const batch = writeBatch(db);
        batch.set(doc(db, `users/${activeUid}/pyqSources`, source.id), source);
        for (const pq of extractedQuestions) {
          batch.set(doc(db, `users/${activeUid}/pyqQuestions`, pq.id), pq);
        }
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${activeUid}/pyqSources`);
        }
      } else {
        persistDemoPatch((prev) => ({
          ...prev,
          pyqSources: [source, ...prev.pyqSources],
          pyqQuestions: [...extractedQuestions, ...prev.pyqQuestions],
        }));
      }

      return { source, extractedCount: extractedQuestions.length };
    },
    [activeUid, getAuthHeaders, mode, persistDemoPatch],
  );

  const deletePyqSource = useCallback(
    async (source: PyqSource) => {
      if (source.serverFileId) {
        try {
          const headers = await getAuthHeaders();
          await fetch(`/api/materials/${source.serverFileId}`, {
            method: 'DELETE',
            headers,
          });
        } catch {
          // non-blocking cleanup
        }
      }
      const linkedQuestions = pyqQuestions.filter((q) => q.sourceId === source.id);
      if (mode === 'firebase') {
        const batch = writeBatch(db);
        batch.delete(doc(db, `users/${activeUid}/pyqSources`, source.id));
        for (const q of linkedQuestions) {
          batch.delete(doc(db, `users/${activeUid}/pyqQuestions`, q.id));
        }
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${activeUid}/pyqSources/${source.id}`);
        }
      } else {
        persistDemoPatch((prev) => ({
          ...prev,
          pyqSources: prev.pyqSources.filter((s) => s.id !== source.id),
          pyqQuestions: prev.pyqQuestions.filter((q) => q.sourceId !== source.id),
        }));
      }
    },
    [activeUid, getAuthHeaders, mode, persistDemoPatch, pyqQuestions],
  );

  const generatePyqQuizSession = useCallback(
    async (params: {
      examName: string;
      subjectName: string;
      topicName: string;
      years: number[];
      difficulty: QuizDifficulty;
      questionCount: number;
      timeLimitMinutes: number;
      supplementWithAi: boolean;
      negativeMarkingEnabled?: boolean;
      negativeMarkPerWrong?: number;
    }): Promise<Quiz> => {
      const catalogEntry = PYQ_EXAM_CATALOG.find(
        (e) => e.examName.toLowerCase() === params.examName.trim().toLowerCase(),
      );
      const defaultMarksPerQ = catalogEntry?.defaultMarks ?? 1;

      const selection = selectPyqQuestions(pyqQuestions, CURATED_PYQ_BANK, {
        examName: params.examName,
        subjectName: params.subjectName,
        topicName: params.topicName,
        years: params.years,
        difficulty: params.difficulty,
        questionCount: params.questionCount,
      });

      const finalQuestions: QuizQuestion[] = selection.matchedQuestions.map((q) => ({
        ...q,
        marks: q.marks && q.marks > 1 ? q.marks : defaultMarksPerQ,
      }));
      let aiPracticeCount = 0;

      if (selection.deficit > 0 && params.supplementWithAi && navigator.onLine) {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/pyq/generate-practice', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...headers,
          },
          body: JSON.stringify({
            examName: params.examName,
            subjectName: params.subjectName,
            topicName: params.topicName,
            difficulty: params.difficulty,
            count: selection.deficit,
            excludePrompts: finalQuestions.map((q) => q.questionText.slice(0, 140)),
          }),
        });

        const body = (await res.json()) as {
          error?: string;
          questions?: QuizQuestion[];
        };

        if (!res.ok || !Array.isArray(body.questions) || body.questions.length === 0) {
          throw new Error(
            body.error ||
              'Failed to generate supplemental AI practice questions. You can disable AI supplementation to practice available authentic PYQs directly.',
          );
        }

        for (const aq of body.questions.slice(0, selection.deficit)) {
          finalQuestions.push({
            ...aq,
            isAuthenticPyq: false,
            examYear: null,
            originLabel: 'AI-Generated Practice Question',
            sourceLabel: 'AI-Generated Practice Question (Gemini)',
            marks: defaultMarksPerQ,
          });
          aiPracticeCount += 1;
        }
      }

      if (finalQuestions.length === 0) {
        throw new Error(
          !navigator.onLine
            ? `Offline Mode: No cached PYQs matched ${params.examName} · ${params.subjectName}. Launch a previously cached PYQ quiz or adjust filters to match your offline PYQ bank.`
            : `No verified PYQs found for ${params.examName} · ${params.subjectName}. Enable "AI-Generated Practice Question" supplementation or upload a PYQ PDF to begin.`,
        );
      }

      const topicSuffix =
        params.topicName && params.topicName !== 'ALL' ? params.topicName : 'Full Subject';
      const nowIso = new Date().toISOString();
      const quiz: Quiz = omitUndefined({
        id: makeSafeId('quiz_pyq'),
        userId: activeUid,
        quizMode: 'pyq',
        examName: params.examName,
        subjectName: params.subjectName,
        topicName: topicSuffix,
        ...(params.years.length > 0 ? { selectedYears: [...params.years] } : {}),
        authenticCount: selection.authenticCount,
        aiPracticeCount,
        title: `${params.examName} ${params.subjectName} — ${topicSuffix}`,
        difficulty: params.difficulty,
        questionCount: finalQuestions.length,
        timeLimitMinutes: params.timeLimitMinutes,
        ...(params.negativeMarkingEnabled !== undefined
          ? { negativeMarkingEnabled: params.negativeMarkingEnabled }
          : {}),
        ...(typeof params.negativeMarkPerWrong === 'number'
          ? { negativeMarkPerWrong: params.negativeMarkPerWrong }
          : {}),
        questions: finalQuestions,
        createdAt: nowIso,
      });

      return await saveQuizSession(quiz);
    },
    [activeUid, getAuthHeaders, pyqQuestions, saveQuizSession],
  );

  const fetchPyqAiRecommendations =
    useCallback(async (): Promise<PyqAiRecommendationsResponse> => {
      const headers = await getAuthHeaders();
      const perfSummary = computePyqPerformanceSummary(quizAttempts, performanceRecords);
      const recent = [...quizAttempts]
        .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
        .slice(0, 6)
        .map((a) => ({
          title: a.quizTitle,
          examName: a.examName || 'Practice',
          subjectName: a.subjectName || 'General',
          scorePercent: a.scorePercent,
          incorrectTopics: a.answers
            .filter((ans) => !ans.isCorrect)
            .map((ans) => ans.topicName || ans.relatedTopic || a.topicName || 'General'),
        }));

      const res = await fetch('/api/pyq/recommendations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({
          summary: {
            totalAttempts: perfSummary.totalAttempts,
            averageAccuracy: perfSummary.averageAccuracy,
            latestVsPreviousDelta: perfSummary.latestVsPreviousDelta,
            weakChapters: perfSummary.weakChapters.slice(0, 8),
            subjectBreakdown: perfSummary.subjectBreakdown,
            recentAttempts: recent,
          },
        }),
      });

      const body = (await res.json()) as Partial<PyqAiRecommendationsResponse> & {
        error?: string;
      };
      if (!res.ok || !body.coachSummary) {
        throw new Error(
          body.error || 'Could not retrieve PYQ AI recommendations right now. Please retry.',
        );
      }

      return {
        coachSummary: body.coachSummary,
        weakTopics: Array.isArray(body.weakTopics) ? body.weakTopics : [],
        revisionTopics: Array.isArray(body.revisionTopics) ? body.revisionTopics : [],
        recommendedPracticeSets: Array.isArray(body.recommendedPracticeSets)
          ? body.recommendedPracticeSets
          : [],
      };
    }, [getAuthHeaders, performanceRecords, quizAttempts]);

  const saveQuizAttempt = useCallback(
    async (attempt: QuizAttempt) => {
      const clean = omitUndefined({ ...attempt, userId: activeUid });
      const perfRecord = omitUndefined(buildPerformanceRecordFromAttempt(clean));
      if (mode === 'firebase') {
        if (!navigator.onLine) {
          setQuizAttempts((prev) => mergeOfflineCachedItems([clean], prev));
          setPerformanceRecords((prev) => mergeOfflineCachedItems([perfRecord], prev));
          await enqueuePendingSyncOp({
            id: makeSafeId('sync_att'),
            userId: activeUid,
            kind: 'save_attempt',
            payload: clean,
            createdAt: new Date().toISOString(),
          });
          setPendingSyncCount((c) => c + 1);
          return;
        }
        const batch = writeBatch(db);
        batch.set(doc(db, `users/${activeUid}/quizAttempts`, clean.id), clean);
        batch.set(doc(db, `users/${activeUid}/performanceRecords`, perfRecord.id), perfRecord);
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${activeUid}/quizAttempts`);
        }
      } else {
        persistDemoPatch((prev) => ({
          ...prev,
          quizAttempts: [clean, ...prev.quizAttempts],
          performanceRecords: [perfRecord, ...(prev.performanceRecords || [])],
        }));
      }
    },
    [activeUid, mode, persistDemoPatch],
  );

  const syncOfflineQueue = useCallback(async (): Promise<number> => {
    if (mode !== 'firebase' || !navigator.onLine) return 0;
    const ops = await listPendingSyncOps(activeUid);
    if (ops.length === 0) {
      setPendingSyncCount(0);
      return 0;
    }

    let synced = 0;
    for (const op of ops) {
      try {
        if (op.kind === 'save_quiz') {
          const quizPayload = omitUndefined({ ...(op.payload as Quiz), userId: activeUid });
          await setDoc(doc(db, `users/${activeUid}/quizzes`, quizPayload.id), quizPayload);
        } else if (op.kind === 'save_attempt') {
          const attPayload = omitUndefined({ ...(op.payload as QuizAttempt), userId: activeUid });
          const perfPayload = omitUndefined(buildPerformanceRecordFromAttempt(attPayload));
          const batch = writeBatch(db);
          batch.set(doc(db, `users/${activeUid}/quizAttempts`, attPayload.id), attPayload);
          batch.set(
            doc(db, `users/${activeUid}/performanceRecords`, perfPayload.id),
            perfPayload,
          );
          await batch.commit();
        }
        await removePendingSyncOp(op.id);
        synced += 1;
      } catch {
        // Keep unsynced op in queue for next online retry
      }
    }
    const remaining = await listPendingSyncOps(activeUid);
    setPendingSyncCount(remaining.length);
    return synced;
  }, [activeUid, mode]);

  // Persist workspace snapshot and seed IndexedDB material/quiz caches automatically
  useEffect(() => {
    if (mode !== 'firebase' && mode !== 'demo') return;
    let cancelled = false;

    const persistOfflineCaches = async () => {
      await saveWorkspaceSnapshot({
        uid: activeUid,
        updatedAt: new Date().toISOString(),
        profile,
        exams,
        subjects,
        topics,
        tasks,
        materials,
        pyqSources,
        pyqQuestions,
        quizzes,
        quizAttempts,
        performanceRecords,
        notifications,
        doubtMessages,
        flashcardDecks,
      });

      const existingMats = await listOfflineMaterialsForUser(activeUid);
      const existingMatMap = new Map(existingMats.map((m) => [m.id, m]));
      for (const m of materials) {
        if (!existingMatMap.has(m.id)) {
          await putOfflineMaterial(
            buildOfflineMaterialEntry({
              userId: activeUid,
              material: m,
              textContent: m.extractedTextPreview || '',
            }),
          );
        }
      }

      const existingQuizzes = await listOfflineQuizzesForUser(activeUid);
      const existingQuizIds = new Set(existingQuizzes.map((q) => q.id));
      for (const q of quizzes) {
        if (!existingQuizIds.has(q.id)) {
          await putOfflineQuiz(
            buildOfflineQuizEntry({
              userId: activeUid,
              quiz: q,
              isPinnedOffline: true,
            }),
          );
        }
      }

      if (!cancelled) {
        const [allMats, allQuizzes, ops] = await Promise.all([
          listOfflineMaterialsForUser(activeUid),
          listOfflineQuizzesForUser(activeUid),
          listPendingSyncOps(activeUid),
        ]);
        if (!cancelled) {
          setCachedMaterialIds(allMats.map((m) => m.id));
          setCachedQuizIds(allQuizzes.map((q) => q.id));
          setPendingSyncCount(ops.length);
        }
      }
    };

    void persistOfflineCaches();
    return () => {
      cancelled = true;
    };
  }, [
    activeUid,
    doubtMessages,
    exams,
    flashcardDecks,
    materials,
    mode,
    notifications,
    performanceRecords,
    profile,
    pyqQuestions,
    pyqSources,
    quizAttempts,
    quizzes,
    subjects,
    tasks,
    topics,
  ]);

  useEffect(() => {
    if (isOnline && mode === 'firebase') {
      void syncOfflineQueue();
    }
  }, [isOnline, mode, syncOfflineQueue]);

  // --- AI Student Doubt Solver ---
  const openDoubtDrawer = useCallback((seed?: DoubtSeedContext) => {
    if (seed) {
      setDoubtSeed(seed);
    }
    setIsDoubtDrawerOpen(true);
  }, []);

  const closeDoubtDrawer = useCallback(() => {
    setIsDoubtDrawerOpen(false);
  }, []);

  const clearDoubtSeed = useCallback(() => {
    setDoubtSeed(null);
  }, []);

  const sortedDoubtMessages = useMemo(
    () => [...doubtMessages].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [doubtMessages],
  );

  const askDoubt = useCallback(
    async (params: {
      message: string;
      subjectName?: string;
      examName?: string;
      contextLabel?: string;
      materialId?: string;
      imageAttachment?: { mimeType: string; dataBase64: string };
      onChunk?: (accumulatedText: string) => void;
    }): Promise<DoubtMessage> => {
      const trimmedPrompt = params.message.trim();
      if (!trimmedPrompt && !params.imageAttachment?.dataBase64) {
        throw new Error('Please type your doubt or attach a question image.');
      }

      const displayUserContent = (
        trimmedPrompt || 'Please explain and solve the question shown in the attached image step-by-step.'
      ).slice(0, 12000);

      const userMsgNow = new Date().toISOString();
      const userMessage: DoubtMessage = omitUndefined({
        id: makeSafeId('dm_u'),
        userId: activeUid,
        role: 'user',
        content: displayUserContent,
        ...(params.subjectName ? { subjectName: params.subjectName.slice(0, 120) } : {}),
        ...(params.examName ? { examName: params.examName.slice(0, 120) } : {}),
        ...(params.contextLabel ? { contextLabel: params.contextLabel.slice(0, 240) } : {}),
        ...(params.imageAttachment ? { hasAttachment: true } : {}),
        createdAt: userMsgNow,
      });

      const persistDoubtMessage = async (msg: DoubtMessage) => {
        if (mode === 'firebase') {
          const path = `users/${activeUid}/doubtMessages/${msg.id}`;
          try {
            await setDoc(doc(db, path), msg);
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, path);
          }
        } else {
          persistDemoPatch((prev) => ({
            ...prev,
            doubtMessages: [...(prev.doubtMessages || []), msg],
          }));
        }
      };

      await persistDoubtMessage(userMessage);

      const selectedMaterial = params.materialId
        ? materials.find((m) => m.id === params.materialId)
        : undefined;
      const perfSummary = computePyqPerformanceSummary(quizAttempts, performanceRecords);
      const upcomingExams = exams
        .filter((e) => e.status === 'upcoming')
        .slice(0, 4)
        .map((e) => e.title);

      const headers = await getAuthHeaders();
      const response = await fetch('/api/doubts/ask', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({
          message: trimmedPrompt,
          history: sortedDoubtMessages.slice(-10).map((m) => ({
            role: m.role,
            content: m.content,
          })),
          subjectName: params.subjectName,
          examName: params.examName,
          contextLabel: params.contextLabel,
          materialServerFileId: selectedMaterial?.serverFileId,
          materialTitle: selectedMaterial?.title,
          materialPreviewText: selectedMaterial?.extractedTextPreview,
          imageAttachment: params.imageAttachment,
          studentContext: {
            upcomingExams,
            weakTopics: perfSummary.weakChapters.slice(0, 5).map((w) => w.topicName),
          },
        }),
      });

      const contentType = response.headers.get('content-type') || '';
      if (!response.ok || !contentType.includes('text/event-stream') || !response.body) {
        let errorMsg = 'Unable to reach AI Doubt Solver right now. Please retry.';
        try {
          const errBody = (await response.json()) as { error?: string };
          if (errBody?.error) errorMsg = errBody.error;
        } catch {
          // ignore JSON parse errors on fallback
        }
        throw new Error(errorMsg);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let accumulated = '';
      let streamError: string | null = null;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const evt of events) {
          const lines = evt.split('\n');
          for (const line of lines) {
            if (!line.startsWith('data:')) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr) continue;
            try {
              const payload = JSON.parse(jsonStr) as {
                text?: string;
                done?: boolean;
                error?: string;
              };
              if (payload.error) {
                streamError = payload.error;
              } else if (typeof payload.text === 'string' && payload.text) {
                accumulated += payload.text;
                params.onChunk?.(accumulated);
              }
            } catch {
              // ignore malformed partial SSE chunk
            }
          }
        }
      }

      if (streamError) {
        throw new Error(streamError);
      }

      const finalText = accumulated.trim().slice(0, 12000);
      if (!finalText) {
        throw new Error('AI Doubt Solver returned an empty response. Please retry.');
      }

      const assistantMessage: DoubtMessage = omitUndefined({
        id: makeSafeId('dm_a'),
        userId: activeUid,
        role: 'assistant',
        content: finalText,
        ...(params.subjectName ? { subjectName: params.subjectName.slice(0, 120) } : {}),
        ...(params.examName ? { examName: params.examName.slice(0, 120) } : {}),
        ...(params.contextLabel ? { contextLabel: params.contextLabel.slice(0, 240) } : {}),
        createdAt: new Date().toISOString(),
      });

      await persistDoubtMessage(assistantMessage);
      return assistantMessage;
    },
    [
      activeUid,
      exams,
      getAuthHeaders,
      materials,
      mode,
      performanceRecords,
      persistDemoPatch,
      quizAttempts,
      sortedDoubtMessages,
    ],
  );

  const clearDoubtHistory = useCallback(async () => {
    if (sortedDoubtMessages.length === 0) return;
    if (mode === 'firebase') {
      const batch = writeBatch(db);
      for (const m of sortedDoubtMessages) {
        batch.delete(doc(db, `users/${activeUid}/doubtMessages`, m.id));
      }
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${activeUid}/doubtMessages`);
      }
    } else {
      persistDemoPatch((prev) => ({
        ...prev,
        doubtMessages: [],
      }));
    }
  }, [activeUid, mode, persistDemoPatch, sortedDoubtMessages]);

  // --- AI Flashcards & Active Recall ---
  const generateFlashcardsFromMaterial = useCallback(
    async (params: {
      material: StudyMaterial;
      cardCount: number;
      focusMode: FlashcardFocusMode;
      title?: string;
    }): Promise<FlashcardDeck> => {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/flashcards/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({
          serverFileId: params.material.serverFileId,
          extractedText: params.material.extractedTextPreview,
          materialTitle: params.material.title,
          subjectName: params.material.subjectName,
          cardCount: params.cardCount,
          focusMode: params.focusMode,
        }),
      });

      const body = (await res.json()) as {
        error?: string;
        cards?: FlashcardDeck['cards'];
      };

      if (!res.ok || !Array.isArray(body.cards) || body.cards.length === 0) {
        throw new Error(
          body.error || 'AI flashcard generation failed. Please check your connection and retry.',
        );
      }

      const nowIso = new Date().toISOString();
      const deck: FlashcardDeck = omitUndefined({
        id: makeSafeId('fcd'),
        userId: activeUid,
        materialId: params.material.id,
        materialTitle: params.material.title.slice(0, 200),
        ...(params.material.subjectId ? { subjectId: params.material.subjectId } : {}),
        ...(params.material.subjectName
          ? { subjectName: params.material.subjectName.slice(0, 120) }
          : {}),
        title: (params.title?.trim() || `${params.material.title} — Flashcards`).slice(0, 200),
        focusMode: params.focusMode,
        cardCount: body.cards.length,
        cards: body.cards.slice(0, 30),
        masteredCardIds: [],
        reviewCardIds: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      if (mode === 'firebase') {
        const path = `users/${activeUid}/flashcardDecks/${deck.id}`;
        try {
          await setDoc(doc(db, path), deck);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      } else {
        persistDemoPatch((prev) => ({
          ...prev,
          flashcardDecks: [deck, ...(prev.flashcardDecks || [])],
        }));
      }
      return deck;
    },
    [activeUid, getAuthHeaders, mode, persistDemoPatch],
  );

  const recordFlashcardDecision = useCallback(
    async (deck: FlashcardDeck, cardId: string, decision: 'mastered' | 'review') => {
      const nextLists = applyCardRecallDecision(deck, cardId, decision);
      const nowIso = new Date().toISOString();
      const patch = {
        masteredCardIds: nextLists.masteredCardIds,
        reviewCardIds: nextLists.reviewCardIds,
        lastStudiedAt: nowIso,
        updatedAt: nowIso,
      };
      if (mode === 'firebase') {
        const path = `users/${activeUid}/flashcardDecks/${deck.id}`;
        try {
          await updateDoc(doc(db, path), patch);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      } else {
        persistDemoPatch((prev) => ({
          ...prev,
          flashcardDecks: (prev.flashcardDecks || []).map((d) =>
            d.id === deck.id ? { ...d, ...patch } : d,
          ),
        }));
      }
    },
    [activeUid, mode, persistDemoPatch],
  );

  const resetFlashcardDeckProgress = useCallback(
    async (deck: FlashcardDeck) => {
      const nowIso = new Date().toISOString();
      const patch = {
        masteredCardIds: [] as string[],
        reviewCardIds: [] as string[],
        updatedAt: nowIso,
      };
      if (mode === 'firebase') {
        const path = `users/${activeUid}/flashcardDecks/${deck.id}`;
        try {
          await updateDoc(doc(db, path), patch);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      } else {
        persistDemoPatch((prev) => ({
          ...prev,
          flashcardDecks: (prev.flashcardDecks || []).map((d) =>
            d.id === deck.id ? { ...d, ...patch } : d,
          ),
        }));
      }
    },
    [activeUid, mode, persistDemoPatch],
  );

  const deleteFlashcardDeck = useCallback(
    async (deckId: string) => {
      if (mode === 'firebase') {
        const path = `users/${activeUid}/flashcardDecks/${deckId}`;
        try {
          await deleteDoc(doc(db, path));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, path);
        }
      } else {
        persistDemoPatch((prev) => ({
          ...prev,
          flashcardDecks: (prev.flashcardDecks || []).filter((d) => d.id !== deckId),
        }));
      }
    },
    [activeUid, mode, persistDemoPatch],
  );

  // --- Notifications ---
  const markNotificationRead = useCallback(
    async (id: string) => {
      if (mode === 'firebase') {
        const path = `users/${activeUid}/notifications/${id}`;
        try {
          await updateDoc(doc(db, path), { isRead: true });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      } else {
        persistDemoPatch((prev) => ({
          ...prev,
          notifications: prev.notifications.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
        }));
      }
    },
    [activeUid, mode, persistDemoPatch],
  );

  const markAllNotificationsRead = useCallback(async () => {
    const unread = notifications.filter((n) => !n.isRead);
    if (unread.length === 0) return;
    if (mode === 'firebase') {
      const batch = writeBatch(db);
      for (const n of unread) {
        batch.update(doc(db, `users/${activeUid}/notifications`, n.id), { isRead: true });
      }
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${activeUid}/notifications`);
      }
    } else {
      persistDemoPatch((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) => ({ ...n, isRead: true })),
      }));
    }
  }, [activeUid, mode, notifications, persistDemoPatch]);

  const value = useMemo<StudyContextValue>(
    () => ({
      mode,
      firebaseUser,
      profile,
      exams,
      subjects,
      topics,
      tasks,
      materials,
      pyqSources,
      pyqQuestions,
      quizzes,
      quizAttempts,
      performanceRecords,
      notifications,
      doubtMessages: sortedDoubtMessages,
      flashcardDecks,
      isOnline,
      swStatus,
      cachedMaterialIds,
      cachedQuizIds,
      pendingSyncCount,
      isDoubtDrawerOpen,
      doubtSeed,
      openDoubtDrawer,
      closeDoubtDrawer,
      clearDoubtSeed,
      theme,
      setTheme,
      signInWithGoogle,
      signInWithEmail,
      registerWithEmail,
      enterDemoMode,
      resetDemoData,
      logout,
      updateUserProfile,
      changePassword,
      loadSampleDataForAccount,
      addExam,
      updateExam,
      deleteExam,
      addSubject,
      updateSubject,
      deleteSubject,
      addTopic,
      toggleTopicCompleted,
      deleteTopic,
      addTask,
      updateTask,
      toggleTaskStatus,
      deleteTask,
      generateAndSaveSchedule,
      uploadMaterialPdf,
      deleteMaterial,
      getAuthHeaders,
      downloadMaterialPdf,
      generateQuizFromMaterial,
      uploadPyqPdf,
      deletePyqSource,
      generatePyqQuizSession,
      saveQuizSession,
      fetchPyqAiRecommendations,
      saveQuizAttempt,
      askDoubt,
      clearDoubtHistory,
      generateFlashcardsFromMaterial,
      recordFlashcardDecision,
      resetFlashcardDeckProgress,
      deleteFlashcardDeck,
      cacheMaterialOffline,
      removeMaterialOffline,
      cacheQuizOffline,
      removeQuizOffline,
      syncOfflineQueue,
      markNotificationRead,
      markAllNotificationsRead,
    }),
    [
      mode,
      firebaseUser,
      profile,
      exams,
      subjects,
      topics,
      tasks,
      materials,
      pyqSources,
      pyqQuestions,
      quizzes,
      quizAttempts,
      performanceRecords,
      notifications,
      sortedDoubtMessages,
      flashcardDecks,
      isOnline,
      swStatus,
      cachedMaterialIds,
      cachedQuizIds,
      pendingSyncCount,
      isDoubtDrawerOpen,
      doubtSeed,
      openDoubtDrawer,
      closeDoubtDrawer,
      clearDoubtSeed,
      theme,
      setTheme,
      signInWithGoogle,
      signInWithEmail,
      registerWithEmail,
      enterDemoMode,
      resetDemoData,
      logout,
      updateUserProfile,
      changePassword,
      loadSampleDataForAccount,
      addExam,
      updateExam,
      deleteExam,
      addSubject,
      updateSubject,
      deleteSubject,
      addTopic,
      toggleTopicCompleted,
      deleteTopic,
      addTask,
      updateTask,
      toggleTaskStatus,
      deleteTask,
      generateAndSaveSchedule,
      uploadMaterialPdf,
      deleteMaterial,
      getAuthHeaders,
      downloadMaterialPdf,
      generateQuizFromMaterial,
      uploadPyqPdf,
      deletePyqSource,
      generatePyqQuizSession,
      saveQuizSession,
      fetchPyqAiRecommendations,
      saveQuizAttempt,
      askDoubt,
      clearDoubtHistory,
      generateFlashcardsFromMaterial,
      recordFlashcardDecision,
      resetFlashcardDeckProgress,
      deleteFlashcardDeck,
      cacheMaterialOffline,
      removeMaterialOffline,
      cacheQuizOffline,
      removeQuizOffline,
      syncOfflineQueue,
      markNotificationRead,
      markAllNotificationsRead,
    ],
  );

  return <StudyContext.Provider value={value}>{children}</StudyContext.Provider>;
};
