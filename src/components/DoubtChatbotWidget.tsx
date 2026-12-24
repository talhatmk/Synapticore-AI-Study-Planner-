import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  ImagePlus,
  Maximize2,
  MessageCircleQuestion,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import type { NavSection } from '../types/study';
import { DoubtMessageContent } from './DoubtMessageContent';

const CORE_SUBJECT_SUGGESTIONS = [
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Computer Science',
];

const QUICK_STARTERS = [
  'Explain this concept simply with an everyday analogy and formula.',
  'Walk me through a typical competitive exam numerical step-by-step.',
  'What are the most common exam traps students miss in this topic?',
];

interface DoubtChatbotWidgetProps {
  activeSection: NavSection;
  onExpandToFullView: () => void;
}

export const DoubtChatbotWidget: React.FC<DoubtChatbotWidgetProps> = ({
  activeSection,
  onExpandToFullView,
}) => {
  const {
    subjects,
    exams,
    materials,
    doubtMessages,
    isDoubtDrawerOpen,
    doubtSeed,
    openDoubtDrawer,
    closeDoubtDrawer,
    clearDoubtSeed,
    askDoubt,
    clearDoubtHistory,
  } = useStudy();

  const [selectedSubject, setSelectedSubject] = useState<string>('General');
  const [selectedMaterialId, setSelectedMaterialId] = useState<string>('');
  const [contextLabel, setContextLabel] = useState<string>('');
  const [contextExam, setContextExam] = useState<string>('');
  const [input, setInput] = useState<string>('');
  const [imageAttachment, setImageAttachment] = useState<{
    mimeType: string;
    dataBase64: string;
    previewUrl: string;
    name: string;
  } | null>(null);

  const [sending, setSending] = useState(false);
  const [streamingReply, setStreamingReply] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const subjectOptions = useMemo(() => {
    const set = new Set<string>();
    subjects.forEach((s) => set.add(s.name));
    CORE_SUBJECT_SUGGESTIONS.forEach((s) => set.add(s));
    return Array.from(set);
  }, [subjects]);

  const defaultUpcomingExam = useMemo(
    () => exams.find((e) => e.status === 'upcoming')?.title || '',
    [exams],
  );

  useEffect(() => {
    if (doubtSeed && isDoubtDrawerOpen) {
      if (doubtSeed.subjectName) setSelectedSubject(doubtSeed.subjectName);
      if (doubtSeed.examName) setContextExam(doubtSeed.examName);
      if (doubtSeed.contextLabel) setContextLabel(doubtSeed.contextLabel);
      if (doubtSeed.materialId) setSelectedMaterialId(doubtSeed.materialId);
      if (doubtSeed.prompt) setInput(doubtSeed.prompt);
      clearDoubtSeed();
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [doubtSeed, isDoubtDrawerOpen, clearDoubtSeed]);

  useEffect(() => {
    if (isDoubtDrawerOpen) {
      feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [doubtMessages.length, streamingReply, isDoubtDrawerOpen]);

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setErrorMsg('Please choose a PNG, JPEG, or WebP screenshot of your question.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setErrorMsg('Image must be under 4 MB.');
      return;
    }
    setErrorMsg('');
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) return;
      setImageAttachment({
        mimeType: file.type,
        dataBase64: result,
        previewUrl: result,
        name: file.name,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e?: React.FormEvent, overridePrompt?: string) => {
    e?.preventDefault();
    const messageToSend = (overridePrompt ?? input).trim();
    if ((!messageToSend && !imageAttachment) || sending) return;

    setErrorMsg('');
    setSending(true);
    setStreamingReply('');
    if (!overridePrompt) setInput('');
    const pendingImg = imageAttachment;
    setImageAttachment(null);

    try {
      await askDoubt({
        message: messageToSend,
        subjectName: selectedSubject !== 'General' ? selectedSubject : undefined,
        examName: contextExam || defaultUpcomingExam || undefined,
        contextLabel: contextLabel || undefined,
        materialId: selectedMaterialId || undefined,
        imageAttachment: pendingImg
          ? { mimeType: pendingImg.mimeType, dataBase64: pendingImg.dataBase64 }
          : undefined,
        onChunk: (acc) => setStreamingReply(acc),
      });
      setContextLabel('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not reach AI Doubt Solver. Please retry.',
      );
      if (!overridePrompt && messageToSend) {
        setInput(messageToSend);
      }
      if (pendingImg) setImageAttachment(pendingImg);
    } finally {
      setSending(false);
      setStreamingReply('');
    }
  };

  const handleCopyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleClearConfirm = async () => {
    await clearDoubtHistory();
    setConfirmClear(false);
    setContextLabel('');
  };

  return (
    <>
      {/* Floating Quick-Ask Launcher (hidden when already inside Drawer or dedicated Doubt Solver page) */}
      {!isDoubtDrawerOpen && activeSection !== 'doubts' && (
        <button
          type="button"
          onClick={() => openDoubtDrawer()}
          aria-label="Open AI Doubt Solver"
          className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 h-11 sm:h-12 px-4 rounded-2xl bg-indigo-600 text-white hover:bg-indigo-700 shadow-lg shadow-indigo-600/25 inline-flex items-center gap-2 text-xs sm:text-sm font-semibold whitespace-nowrap transition-all duration-150 cursor-pointer"
        >
          <MessageCircleQuestion className="w-4 h-4 shrink-0" />
          <span>Ask Doubt</span>
        </button>
      )}

      {/* Slide-Over Doubt Solver Drawer */}
      {isDoubtDrawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="doubt-drawer-title"
          className="fixed inset-0 z-[60] flex justify-end"
        >
          <div
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs"
            onClick={closeDoubtDrawer}
            aria-hidden="true"
          />

          <section className="relative z-10 w-full sm:w-[460px] h-full bg-white dark:bg-[#0C1220] border-l border-slate-200/90 dark:border-slate-800 shadow-2xl flex flex-col">
            {/* Drawer Header */}
            <header className="px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-indigo-600/10 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <MessageCircleQuestion className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="doubt-drawer-title"
                    className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate"
                  >
                    AI Doubt Solver
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    Ask right here · {selectedSubject}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    closeDoubtDrawer();
                    onExpandToFullView();
                  }}
                  title="Open full Doubt Solver workspace"
                  aria-label="Open full Doubt Solver workspace"
                  className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>

                {doubtMessages.length > 0 && !confirmClear && (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    title="Clear conversation"
                    aria-label="Clear doubt conversation"
                    className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={closeDoubtDrawer}
                  aria-label="Close AI Doubt Solver"
                  className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </header>

            {confirmClear && (
              <div className="px-5 py-2.5 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-700 dark:text-slate-300 font-medium">
                  Clear saved doubt history?
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleClearConfirm}
                    className="px-2.5 py-1 rounded-md bg-red-600 text-white font-semibold hover:bg-red-700 cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
            )}

            {/* Context Controls */}
            <div className="px-4 py-2.5 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 grid grid-cols-2 gap-2 shrink-0">
              <select
                aria-label="Subject focus for doubt"
                value={selectedSubject}
                onChange={(e) => setSelectedSubject(e.target.value)}
                className="editorial-input px-2.5 py-1.5 text-xs font-medium"
              >
                <option value="General">All Subjects</option>
                {subjectOptions.map((sub) => (
                  <option key={sub} value={sub}>
                    {sub}
                  </option>
                ))}
              </select>

              <select
                aria-label="Ground answer in study material PDF"
                value={selectedMaterialId}
                onChange={(e) => setSelectedMaterialId(e.target.value)}
                className="editorial-input px-2.5 py-1.5 text-xs font-medium truncate"
              >
                <option value="">No PDF attached</option>
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    Notes: {m.title}
                  </option>
                ))}
              </select>
            </div>

            {contextLabel && (
              <div className="px-4 py-2 bg-indigo-50/80 dark:bg-indigo-950/35 border-b border-indigo-200/70 dark:border-indigo-900/60 flex items-center justify-between gap-2 text-xs text-indigo-800 dark:text-indigo-200 shrink-0">
                <span className="truncate font-medium">Context: {contextLabel}</span>
                <button
                  type="button"
                  onClick={() => setContextLabel('')}
                  aria-label="Clear active question context"
                  className="text-indigo-600 dark:text-indigo-300 hover:underline shrink-0 cursor-pointer"
                >
                  Clear
                </button>
              </div>
            )}

            {/* Message Feed */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
              {doubtMessages.length === 0 && !sending ? (
                <div className="py-6 space-y-4">
                  <div className="space-y-1.5">
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                      Stuck on a concept or question?
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      Ask any academic doubt right here—type a formula question, reference your uploaded PDF notes, or upload a screenshot of a problem for step-by-step help.
                    </p>
                  </div>

                  <div className="space-y-2 pt-1">
                    <p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                      Try asking
                    </p>
                    {QUICK_STARTERS.map((starter) => (
                      <button
                        key={starter}
                        type="button"
                        onClick={() => handleSubmit(undefined, starter)}
                        className="w-full text-left px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 hover:border-indigo-400 dark:hover:border-indigo-600 text-xs text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                      >
                        {starter}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  {doubtMessages.map((msg) => {
                    const isUser = msg.role === 'user';
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                      >
                        {msg.contextLabel && (
                          <span className="text-[11px] text-slate-400 dark:text-slate-500 mb-1 px-1">
                            {msg.contextLabel}
                          </span>
                        )}
                        <div
                          className={`max-w-[90%] rounded-2xl px-4 py-3 ${
                            isUser
                              ? 'bg-indigo-600 text-white rounded-br-sm'
                              : 'bg-slate-100/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-200 rounded-bl-sm'
                          }`}
                        >
                          {msg.hasAttachment && isUser && (
                            <p className="text-[11px] text-indigo-100 mb-1 font-medium">
                              Attached problem image
                            </p>
                          )}
                          <DoubtMessageContent content={msg.content} isUser={isUser} />
                        </div>

                        {!isUser && (
                          <div className="mt-1 px-1 flex items-center gap-3 text-[11px] text-slate-400 dark:text-slate-500">
                            <button
                              type="button"
                              onClick={() => handleCopyMessage(msg.id, msg.content)}
                              className="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-300 cursor-pointer"
                            >
                              {copiedId === msg.id ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-500" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {sending && (
                    <div className="flex flex-col items-start">
                      <div className="max-w-[90%] rounded-2xl rounded-bl-sm px-4 py-3 bg-slate-100/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-200">
                        {streamingReply ? (
                          <DoubtMessageContent content={streamingReply} />
                        ) : (
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            Working through your doubt step-by-step...
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="p-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 flex items-start gap-2 text-xs text-red-800 dark:text-red-200"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div ref={feedEndRef} />
            </div>

            {/* Composer */}
            <form
              onSubmit={handleSubmit}
              className="p-3.5 border-t border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#0C1220] space-y-2.5 shrink-0"
            >
              {imageAttachment && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={imageAttachment.previewUrl}
                      alt="Attached question"
                      className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                    <span className="text-xs text-slate-700 dark:text-slate-300 truncate">
                      {imageAttachment.name}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setImageAttachment(null)}
                    aria-label="Remove attached image"
                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              <div className="flex items-end gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleImagePick}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={sending}
                  title="Attach question screenshot or diagram"
                  aria-label="Attach question image"
                  className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700/90 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                >
                  <ImagePlus className="w-4 h-4" />
                </button>

                <textarea
                  ref={inputRef}
                  rows={2}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSubmit();
                    }
                  }}
                  placeholder="Type your doubt here (Enter to send)..."
                  aria-label="Type your academic doubt"
                  className="editorial-input flex-1 px-3 py-2 text-sm resize-none leading-snug"
                />

                <button
                  type="submit"
                  disabled={sending || (!input.trim() && !imageAttachment)}
                  aria-label="Send doubt"
                  className="h-10 px-3.5 rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{sending ? 'Solving...' : 'Ask'}</span>
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
};
