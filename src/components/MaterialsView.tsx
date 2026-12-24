import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpenCheck,
  BrainCircuit,
  Check,
  Download,
  FileText,
  HardDrive,
  MessageCircleQuestion,
  Search,
  Trash2,
  Upload,
  WifiOff,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import type { StudyMaterial } from '../types/study';

interface MaterialsViewProps {
  onSelectMaterialForQuiz: (material: StudyMaterial) => void;
  onSelectMaterialForFlashcards: (material: StudyMaterial) => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const MaterialsView: React.FC<MaterialsViewProps> = ({
  onSelectMaterialForQuiz,
  onSelectMaterialForFlashcards,
}) => {
  const {
    subjects,
    materials,
    uploadMaterialPdf,
    deleteMaterial,
    downloadMaterialPdf,
    openDoubtDrawer,
    isOnline,
    cachedMaterialIds,
    cacheMaterialOffline,
    removeMaterialOffline,
  } = useStudy();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subjectId, setSubjectId] = useState(subjects[0]?.id || '');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterSubject, setFilterSubject] = useState('all');
  const [expandedPreviewId, setExpandedPreviewId] = useState<string | null>(null);
  const [cachingIds, setCachingIds] = useState<Record<string, boolean>>({});
  const [cacheError, setCacheError] = useState<string | null>(null);

  const handleToggleOfflineCache = async (mat: StudyMaterial) => {
    setCacheError(null);
    setCachingIds((prev) => ({ ...prev, [mat.id]: true }));
    try {
      if (cachedMaterialIds.includes(mat.id)) {
        await removeMaterialOffline(mat.id);
      } else {
        await cacheMaterialOffline(mat);
      }
    } catch (err) {
      setCacheError(
        err instanceof Error
          ? err.message
          : 'Unable to update offline cache for this material.',
      );
    } finally {
      setCachingIds((prev) => ({ ...prev, [mat.id]: false }));
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0] || null;
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (
      file.type !== 'application/pdf' &&
      !file.name.toLowerCase().endsWith('.pdf')
    ) {
      setUploadError('Invalid file type. Only PDF documents (.pdf) are supported.');
      setSelectedFile(null);
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setUploadError('File exceeds the 20 MB maximum upload size.');
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
    if (!title.trim()) {
      setTitle(file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' '));
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError(null);
    setUploadSuccess(null);

    if (!selectedFile) {
      setUploadError('Please select a PDF document first.');
      return;
    }
    if (!title.trim()) {
      setUploadError('Please provide a material title.');
      return;
    }

    setUploading(true);
    try {
      const created = await uploadMaterialPdf({
        file: selectedFile,
        title: title.trim(),
        description: description.trim(),
        subjectId: subjectId || undefined,
      });
      setUploadSuccess(
        `Uploaded "${created.title}" (${created.pageCount || 1} page${created.pageCount === 1 ? '' : 's'} extracted).`,
      );
      setTitle('');
      setDescription('');
      setSelectedFile(null);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'PDF upload and extraction failed.',
      );
    } finally {
      setUploading(false);
    }
  };

  const filteredMaterials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return materials.filter((m) => {
      if (filterSubject !== 'all' && m.subjectId !== filterSubject) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        (m.description || '').toLowerCase().includes(q) ||
        (m.subjectName || '').toLowerCase().includes(q) ||
        m.fileName.toLowerCase().includes(q)
      );
    });
  }, [materials, searchQuery, filterSubject]);

  return (
    <div className="space-y-6">
      {/* Upload PDF Form */}
      <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
        <div>
          <h2 className="font-editorial text-xl font-semibold text-slate-900 dark:text-white">
            Upload Study Material (PDF)
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Upload lecture notes, textbooks, or question banks in PDF format (up to 20 MB) to organize by subject and generate AI quizzes.
          </p>
        </div>

        {!isOnline && (
          <div className="flex items-start gap-2 p-3.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-sm text-amber-900 dark:text-amber-200">
            <WifiOff className="w-4 h-4 mt-0.5 shrink-0" />
            <span>
              Uploading new PDFs requires an internet connection. Your previously cached study materials below remain readable and downloadable offline.
            </span>
          </div>
        )}

        {uploadError && (
          <div
            role="alert"
            className="flex items-start gap-2 p-3.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-sm text-red-800 dark:text-red-200"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{uploadError}</span>
          </div>
        )}

        {uploadSuccess && (
          <div className="p-3.5 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-sm text-emerald-800 dark:text-emerald-200">
            {uploadSuccess}
          </div>
        )}

        <form onSubmit={handleUpload} className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-4">
            <label
              htmlFor="mat-file"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              PDF File (.pdf)
            </label>
            <input
              id="mat-file"
              type="file"
              accept=".pdf,application/pdf"
              onChange={handleFileChange}
              className="w-full text-sm text-slate-700 dark:text-slate-300 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-indigo-50 dark:file:bg-indigo-950 file:text-indigo-700 dark:file:text-indigo-300 hover:file:bg-indigo-100 cursor-pointer"
            />
          </div>

          <div className="md:col-span-4">
            <label
              htmlFor="mat-title"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Material Title
            </label>
            <input
              id="mat-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Unit 4 Memory Management Notes"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="md:col-span-4">
            <label
              htmlFor="mat-subject"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Subject
            </label>
            <select
              id="mat-subject"
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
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

          <div className="md:col-span-9">
            <label
              htmlFor="mat-desc"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Description (optional)
            </label>
            <input
              id="mat-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief summary of chapters or key concepts covered"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="md:col-span-3 flex items-end">
            <button
              type="submit"
              disabled={uploading || !isOnline}
              className="w-full py-2 px-4 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>
                {!isOnline
                  ? 'Offline (Upload Disabled)'
                  : uploading
                    ? 'Extracting PDF...'
                    : 'Upload Material'}
              </span>
            </button>
          </div>
        </form>
      </section>

      {/* Materials Library */}
      <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Search study materials"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search titles, filenames, or subjects..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <select
            aria-label="Filter materials by subject"
            value={filterSubject}
            onChange={(e) => setFilterSubject(e.target.value)}
            className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
          >
            <option value="all">All Subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        {cacheError && (
          <div
            role="alert"
            className="flex items-start gap-2 p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-800 dark:text-red-200"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{cacheError}</span>
          </div>
        )}

        {filteredMaterials.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <FileText className="w-9 h-9 text-slate-400 mx-auto" />
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No study materials match your search.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {filteredMaterials.map((mat) => {
              const isExpanded = expandedPreviewId === mat.id;
              const isCachedOffline = cachedMaterialIds.includes(mat.id);
              const isCaching = Boolean(cachingIds[mat.id]);
              return (
                <article key={mat.id} className="py-4 space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {mat.subjectName || 'General'} ·{' '}
                        <span className="font-mono tabular-nums">{mat.fileName}</span> ·{' '}
                        <span className="font-mono tabular-nums">
                          {formatFileSize(mat.fileSizeBytes)}
                        </span>
                        {mat.pageCount ? ` · ${mat.pageCount} pages` : ''}
                        {isCachedOffline && (
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                            {' '}
                            · Saved Offline
                          </span>
                        )}
                      </p>
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        {mat.title}
                      </h3>
                      {mat.description && (
                        <p className="text-sm text-slate-600 dark:text-slate-400">
                          {mat.description}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {mat.extractedTextPreview && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedPreviewId(isExpanded ? null : mat.id)
                          }
                          className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          {isExpanded ? 'Hide Excerpt' : 'Preview Text'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleToggleOfflineCache(mat)}
                        disabled={isCaching}
                        aria-pressed={isCachedOffline}
                        aria-label={
                          isCachedOffline
                            ? `Remove ${mat.title} from offline cache`
                            : `Save ${mat.title} for offline access`
                        }
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                          isCachedOffline
                            ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/50'
                            : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {isCachedOffline ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <HardDrive className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {isCaching
                            ? 'Saving...'
                            : isCachedOffline
                              ? 'Saved Offline'
                              : 'Save Offline'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadMaterialPdf(mat)}
                        aria-label={`Download ${mat.title}`}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openDoubtDrawer({
                            subjectName: mat.subjectName,
                            materialId: mat.id,
                            contextLabel: `Notes: ${mat.title}`,
                            prompt: `I have a doubt from my study material "${mat.title}": `,
                          })
                        }
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-indigo-200 dark:border-indigo-800/80 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <MessageCircleQuestion className="w-3.5 h-3.5" />
                        <span>Ask Doubt</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectMaterialForFlashcards(mat)}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <BookOpenCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                        <span>Flashcards</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectMaterialForQuiz(mat)}
                        className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <BrainCircuit className="w-3.5 h-3.5" />
                        <span>Generate Quiz</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteMaterial(mat)}
                        aria-label={`Delete ${mat.title}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {isExpanded && mat.extractedTextPreview && (
                    <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 leading-relaxed max-h-44 overflow-y-auto">
                      {mat.extractedTextPreview}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
