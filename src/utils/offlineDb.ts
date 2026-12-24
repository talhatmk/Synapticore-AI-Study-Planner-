import type {
  AppNotification,
  DoubtMessage,
  Exam,
  FlashcardDeck,
  PerformanceRecord,
  PyqQuestion,
  PyqSource,
  Quiz,
  QuizAttempt,
  StudyMaterial,
  StudyTask,
  Subject,
  Topic,
  UserProfile,
} from '../types/study';

export const OFFLINE_DB_NAME = 'synapticore_offline_v1';
export const OFFLINE_DB_VERSION = 1;

export const STORE_SNAPSHOTS = 'workspace_snapshots';
export const STORE_MATERIALS = 'cached_materials';
export const STORE_QUIZZES = 'cached_quizzes';
export const STORE_SYNC_OPS = 'pending_sync_ops';

export interface WorkspaceOfflineSnapshot {
  uid: string;
  updatedAt: string;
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
}

export interface OfflineMaterialCacheEntry {
  id: string;
  userId: string;
  material: StudyMaterial;
  textContent: string;
  pdfBlob?: Blob;
  pdfSizeBytes: number;
  cachedAt: string;
}

export interface OfflineQuizCacheEntry {
  id: string;
  userId: string;
  quiz: Quiz;
  isPinnedOffline: boolean;
  cachedAt: string;
}

export interface PendingSyncOperation {
  id: string;
  userId: string;
  kind: 'save_quiz' | 'save_attempt';
  payload: Quiz | QuizAttempt;
  createdAt: string;
}

function hasIndexedDb(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);

  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
          db.createObjectStore(STORE_SNAPSHOTS, { keyPath: 'uid' });
        }
        if (!db.objectStoreNames.contains(STORE_MATERIALS)) {
          const matStore = db.createObjectStore(STORE_MATERIALS, { keyPath: 'id' });
          matStore.createIndex('by_userId', 'userId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_QUIZZES)) {
          const quizStore = db.createObjectStore(STORE_QUIZZES, { keyPath: 'id' });
          quizStore.createIndex('by_userId', 'userId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_SYNC_OPS)) {
          const syncStore = db.createObjectStore(STORE_SYNC_OPS, { keyPath: 'id' });
          syncStore.createIndex('by_userId', 'userId', { unique: false });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T | null> {
  return openOfflineDb().then((db) => {
    if (!db) return null;
    return new Promise<T | null>((resolve) => {
      try {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = executor(store);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => resolve(null);
        tx.oncomplete = () => db.close();
        tx.onerror = () => {
          db.close();
          resolve(null);
        };
      } catch {
        db.close();
        resolve(null);
      }
    });
  });
}

function getAllByUserId<T>(storeName: string, userId: string): Promise<T[]> {
  return openOfflineDb().then((db) => {
    if (!db) return [];
    return new Promise<T[]>((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const idx = store.index('by_userId');
        const req = idx.getAll(userId);
        req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as T[]) : []);
        req.onerror = () => resolve([]);
        tx.oncomplete = () => db.close();
      } catch {
        db.close();
        resolve([]);
      }
    });
  });
}

export async function saveWorkspaceSnapshot(snapshot: WorkspaceOfflineSnapshot): Promise<boolean> {
  const res = await withStore(STORE_SNAPSHOTS, 'readwrite', (store) => store.put(snapshot));
  return res !== null;
}

export async function loadWorkspaceSnapshot(
  uid: string,
): Promise<WorkspaceOfflineSnapshot | null> {
  return withStore<WorkspaceOfflineSnapshot>(STORE_SNAPSHOTS, 'readonly', (store) =>
    store.get(uid),
  );
}

export async function putOfflineMaterial(entry: OfflineMaterialCacheEntry): Promise<boolean> {
  const res = await withStore(STORE_MATERIALS, 'readwrite', (store) => store.put(entry));
  return res !== null;
}

export async function getOfflineMaterial(
  id: string,
): Promise<OfflineMaterialCacheEntry | null> {
  return withStore<OfflineMaterialCacheEntry>(STORE_MATERIALS, 'readonly', (store) =>
    store.get(id),
  );
}

export async function listOfflineMaterialsForUser(
  userId: string,
): Promise<OfflineMaterialCacheEntry[]> {
  return getAllByUserId<OfflineMaterialCacheEntry>(STORE_MATERIALS, userId);
}

export async function deleteOfflineMaterial(id: string): Promise<boolean> {
  const res = await withStore(STORE_MATERIALS, 'readwrite', (store) => store.delete(id));
  return res !== null;
}

export async function putOfflineQuiz(entry: OfflineQuizCacheEntry): Promise<boolean> {
  const res = await withStore(STORE_QUIZZES, 'readwrite', (store) => store.put(entry));
  return res !== null;
}

export async function listOfflineQuizzesForUser(
  userId: string,
): Promise<OfflineQuizCacheEntry[]> {
  return getAllByUserId<OfflineQuizCacheEntry>(STORE_QUIZZES, userId);
}

export async function deleteOfflineQuiz(id: string): Promise<boolean> {
  const res = await withStore(STORE_QUIZZES, 'readwrite', (store) => store.delete(id));
  return res !== null;
}

export async function enqueuePendingSyncOp(op: PendingSyncOperation): Promise<boolean> {
  const res = await withStore(STORE_SYNC_OPS, 'readwrite', (store) => store.put(op));
  return res !== null;
}

export async function listPendingSyncOps(userId: string): Promise<PendingSyncOperation[]> {
  const ops = await getAllByUserId<PendingSyncOperation>(STORE_SYNC_OPS, userId);
  return ops.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function removePendingSyncOp(id: string): Promise<boolean> {
  const res = await withStore(STORE_SYNC_OPS, 'readwrite', (store) => store.delete(id));
  return res !== null;
}

/**
 * Pure helper for merging online or freshly fetched records with cached offline records
 * without duplicating items by `id`.
 */
export function mergeOfflineCachedItems<T extends { id: string }>(
  primary: T[],
  cached: T[],
): T[] {
  const seen = new Set<string>();
  const merged: T[] = [];
  for (const item of primary) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  for (const item of cached) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  return merged;
}

export function buildOfflineMaterialEntry(params: {
  userId: string;
  material: StudyMaterial;
  pdfBlob?: Blob;
  textContent?: string;
}): OfflineMaterialCacheEntry {
  const resolvedText = params.textContent ?? params.material.extractedTextPreview ?? '';
  return {
    id: params.material.id,
    userId: params.userId,
    material: params.material,
    textContent: resolvedText,
    ...(params.pdfBlob ? { pdfBlob: params.pdfBlob } : {}),
    pdfSizeBytes: params.pdfBlob?.size ?? params.material.fileSizeBytes ?? resolvedText.length,
    cachedAt: new Date().toISOString(),
  };
}

export function buildOfflineQuizEntry(params: {
  userId: string;
  quiz: Quiz;
  isPinnedOffline?: boolean;
}): OfflineQuizCacheEntry {
  return {
    id: params.quiz.id,
    userId: params.userId,
    quiz: params.quiz,
    isPinnedOffline: params.isPinnedOffline ?? true,
    cachedAt: new Date().toISOString(),
  };
}
