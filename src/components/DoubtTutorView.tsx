import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Copy,
  ImagePlus,
  MessageCircleQuestion,
  Mic,
  MicOff,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { computePyqPerformanceSummary } from '../utils/pyq';
import {
  appendDictatedTranscript,
  extractSpeechTranscriptSegments,
  formatSpeechErrorMessage,
  getSpeechRecognitionConstructor,
  type SpeechRecognitionInstanceLike,
} from '../utils/speech';
import { DoubtMessageContent } from './DoubtMessageContent';

const CORE_SUBJECTS = [
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Computer Science',
];

export const DoubtTutorView: React.FC = () => {
  const {
    exams,
    subjects,
    materials,
    quizAttempts,
    performanceRecords,
    doubtMessages,
    askDoubt,
    clearDoubtHistory,
  } = useStudy();

  const [selectedExam, setSelectedExam] = useState<string>('');
  const [selectedSubject, setSelectedSubject] = useState<string>('General');
  const [selectedMaterialId, setSelectedMaterialId] = useState<string>('');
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
  const [isListening, setIsListening] = useState(false);

  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const dictationBaseInputRef = useRef<string>('');
  const speechSupported = useMemo(() => getSpeechRecognitionConstructor() !== null, []);

  const subjectOptions = useMemo(() => {
    const set = new Set<string>();
    subjects.forEach((s) => set.add(s.name));
    CORE_SUBJECTS.forEach((s) => set.add(s));
    return Array.from(set);
  }, [subjects]);

  const upcomingExams = useMemo(
    () => exams.filter((e) => e.status === 'upcoming'),
    [exams],
  );

  const perfSummary = useMemo(
    () => computePyqPerformanceSummary(quizAttempts, performanceRecords),
    [quizAttempts, performanceRecords],
  );

  useEffect(() => {
    if (!selectedExam && upcomingExams.length > 0) {
      setSelectedExam(upcomingExams[0].title);
    }
  }, [upcomingExams, selectedExam]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [doubtMessages.length, streamingReply]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort?.();
          recognitionRef.current.stop();
        } catch {
          // ignore cleanup errors
        }
        recognitionRef.current = null;
      }
    };
  }, []);

  const stopDictation = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore stop errors
      }
    }
    setIsListening(false);
  };

  const handleToggleDictation = () => {
    if (isListening) {
      stopDictation();
      return;
    }

    const SpeechRecognitionCtor = getSpeechRecognitionConstructor();
    if (!SpeechRecognitionCtor) {
      setErrorMsg(
        'Voice dictation is not supported in this browser. Please use Chrome, Edge, or Safari, or type your question.',
      );
      return;
    }

    setErrorMsg('');
    try {
      const recognition = new SpeechRecognitionCtor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang =
        typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'en-US';

      dictationBaseInputRef.current = input;

      recognition.onstart = () => {
        setErrorMsg('');
        setIsListening(true);
      };

      recognition.onresult = (event) => {
        const { finalSegment, interimSegment } = extractSpeechTranscriptSegments(event);
        const combined = [finalSegment, interimSegment].filter(Boolean).join(' ');
        setInput(appendDictatedTranscript(dictationBaseInputRef.current, combined));
      };

      recognition.onerror = (event) => {
        const friendlyMsg = formatSpeechErrorMessage(event.error);
        if (friendlyMsg) {
          setErrorMsg(friendlyMsg);
        }
        setIsListening(false);
        recognitionRef.current = null;
      };

      recognition.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setErrorMsg('Unable to start microphone dictation. Please check browser permissions.');
      setIsListening(false);
      recognitionRef.current = null;
    }
  };

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setErrorMsg('Please select a PNG, JPEG, or WebP image.');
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

  const handleSend = async (e?: React.FormEvent, promptOverride?: string) => {
    e?.preventDefault();
    if (isListening) {
      stopDictation();
    }
    const messageToSend = (promptOverride ?? input).trim();
    if ((!messageToSend && !imageAttachment) || sending) return;

    setErrorMsg('');
    setSending(true);
    setStreamingReply('');
    if (!promptOverride) setInput('');
    const pendingImg = imageAttachment;
    setImageAttachment(null);

    try {
      await askDoubt({
        message: messageToSend,
        subjectName: selectedSubject !== 'General' ? selectedSubject : undefined,
        examName: selectedExam || undefined,
        materialId: selectedMaterialId || undefined,
        imageAttachment: pendingImg
          ? { mimeType: pendingImg.mimeType, dataBase64: pendingImg.dataBase64 }
          : undefined,
        onChunk: (acc) => setStreamingReply(acc),
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to get an answer right now. Please retry.',
      );
      if (!promptOverride && messageToSend) setInput(messageToSend);
      if (pendingImg) setImageAttachment(pendingImg);
    } finally {
      setSending(false);
      setStreamingReply('');
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Grounding Controls */}
      <section className="editorial-surface p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              AI Academic Doubt Solver
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Ask conceptual questions, step-by-step numericals, code debugging doubts, or upload a screenshot of any problem.
            </p>
          </div>

          {doubtMessages.length > 0 && (
            <div className="shrink-0">
              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear History</span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await clearDoubtHistory();
                      setConfirmClear(false);
                    }}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 cursor-pointer"
                  >
                    Confirm Clear
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
          <div>
            <label
              htmlFor="doubt-exam-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Target Examination
            </label>
            <select
              id="doubt-exam-select"
              value={selectedExam}
              onChange={(e) => setSelectedExam(e.target.value)}
              className="editorial-input w-full px-3 py-2 text-sm"
            >
              <option value="">General Study</option>
              {exams.map((ex) => (
                <option key={ex.id} value={ex.title}>
                  {ex.title}
                </option>
              ))}
              <option value="KCET">KCET</option>
              <option value="JEE Main">JEE Main</option>
              <option value="JEE Advanced">JEE Advanced</option>
              <option value="NEET">NEET</option>
              <option value="GATE">GATE</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="doubt-subject-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Subject Focus
            </label>
            <select
              id="doubt-subject-select"
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              className="editorial-input w-full px-3 py-2 text-sm"
            >
              <option value="General">All Subjects</option>
              {subjectOptions.map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="doubt-material-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Reference Study Material (Optional)
            </label>
            <select
              id="doubt-material-select"
              value={selectedMaterialId}
              onChange={(e) => setSelectedMaterialId(e.target.value)}
              className="editorial-input w-full px-3 py-2 text-sm"
            >
              <option value="">No PDF attached</option>
              {materials.map((mat) => (
                <option key={mat.id} value={mat.id}>
                  {mat.title}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Main Chat + Context Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Conversation Panel */}
        <section className="lg:col-span-8 editorial-surface flex flex-col overflow-hidden">
          <div className="p-5 sm:p-6 min-h-[420px] max-h-[580px] overflow-y-auto space-y-5">
            {doubtMessages.length === 0 && !sending ? (
              <div className="py-12 text-center max-w-md mx-auto space-y-3">
                <div className="w-11 h-11 rounded-2xl bg-indigo-600/10 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
                  <MessageCircleQuestion className="w-5 h-5" />
                </div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Ask your first doubt
                </h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                  Type a question below or pick one of your weak chapters on the right for a guided step-by-step walkthrough.
                </p>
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
                      {(msg.contextLabel || msg.subjectName) && (
                        <span className="text-[11px] text-slate-400 dark:text-slate-500 mb-1 px-1">
                          {[msg.subjectName, msg.contextLabel].filter(Boolean).join(' · ')}
                        </span>
                      )}
                      <div
                        className={`max-w-[88%] rounded-2xl px-4 py-3.5 ${
                          isUser
                            ? 'bg-indigo-600 text-white rounded-br-sm'
                            : 'bg-slate-50 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-200 rounded-bl-sm'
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
                            onClick={() => handleCopy(msg.id, msg.content)}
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
                                <span>Copy answer</span>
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
                    <div className="max-w-[88%] rounded-2xl rounded-bl-sm px-4 py-3.5 bg-slate-50 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-200">
                      {streamingReply ? (
                        <DoubtMessageContent content={streamingReply} />
                      ) : (
                        <span className="text-sm text-slate-500 dark:text-slate-400">
                          Solving step-by-step...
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
                className="p-3.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 flex items-start gap-2 text-xs text-red-800 dark:text-red-200"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div ref={feedEndRef} />
          </div>

          <form
            onSubmit={handleSend}
            className="p-4 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 space-y-3"
          >
            {imageAttachment && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={imageAttachment.previewUrl}
                    alt="Attached question preview"
                    className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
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

            {isListening && (
              <div
                role="status"
                aria-live="polite"
                data-testid="voice-listening-banner"
                className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/80 dark:bg-indigo-950/40 text-xs text-indigo-800 dark:text-indigo-200"
              >
                <span className="inline-flex items-center gap-2 font-medium">
                  <Mic className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>Listening… Speak your question clearly. Your words will appear below.</span>
                </span>
                <button
                  type="button"
                  onClick={stopDictation}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 font-semibold hover:bg-indigo-100/70 dark:hover:bg-indigo-900/50 cursor-pointer shrink-0"
                >
                  Stop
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
                aria-label="Upload question image"
                title="Upload screenshot or handwritten problem"
                className="h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700/90 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer shrink-0 disabled:opacity-50 whitespace-nowrap"
              >
                <ImagePlus className="w-4 h-4" />
                <span className="hidden sm:inline">Image</span>
              </button>

              <button
                type="button"
                onClick={handleToggleDictation}
                disabled={sending}
                aria-pressed={isListening}
                aria-label={isListening ? 'Stop voice dictation' : 'Dictate question with microphone'}
                title={
                  !speechSupported
                    ? 'Voice dictation is not supported in this browser'
                    : isListening
                      ? 'Stop voice dictation'
                      : 'Dictate question using microphone'
                }
                className={`h-11 px-3 rounded-xl border inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer shrink-0 disabled:opacity-50 whitespace-nowrap transition-colors ${
                  isListening
                    ? 'border-rose-400 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/70'
                    : 'border-slate-200 dark:border-slate-700/90 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                <span className="hidden sm:inline">{isListening ? 'Stop' : 'Speak'}</span>
              </button>

              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="Ask any doubt, dictate by voice, or request a step-by-step derivation..."
                aria-label="Doubt prompt"
                className="editorial-input flex-1 min-w-0 px-3.5 py-2.5 text-sm resize-none leading-snug"
              />

              <button
                type="submit"
                disabled={sending || (!input.trim() && !imageAttachment)}
                className="h-11 px-4 sm:px-5 rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 transition-colors inline-flex items-center gap-2 text-sm font-semibold cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Send className="w-4 h-4" />
                <span>{sending ? 'Solving...' : 'Ask Tutor'}</span>
              </button>
            </div>
          </form>
        </section>

        {/* Right Context & Quick-Ask Column */}
        <aside className="lg:col-span-4 editorial-surface divide-y divide-slate-200/80 dark:divide-slate-800/80">
          <div className="p-5 space-y-2">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Workspace Context
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Your tutor automatically considers your active exam targets, linked study notes, and weak chapters from quiz attempts.
            </p>
            <div className="pt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">
              <p>
                <span className="text-slate-400 dark:text-slate-500">Upcoming exams: </span>
                <span className="font-medium">
                  {upcomingExams.length > 0
                    ? upcomingExams.map((e) => e.title).join(' · ')
                    : 'None scheduled'}
                </span>
              </p>
              <p>
                <span className="text-slate-400 dark:text-slate-500">Study PDFs indexed: </span>
                <span className="font-mono font-semibold tabular-nums">{materials.length}</span>
              </p>
            </div>
          </div>

          <div className="p-5 space-y-3">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Quick Topic Clarifiers
            </h3>
            <div className="space-y-2">
              {(perfSummary.weakChapters.length > 0
                ? perfSummary.weakChapters.slice(0, 4).map((w) => ({
                    label: `${w.topicName} (${w.accuracyPercent}% accuracy)`,
                    prompt: `I scored ${w.accuracyPercent}% in ${w.topicName}. Explain the core concepts, common mistakes, and solve one exam-style example step-by-step.`,
                  }))
                : [
                    {
                      label: 'Calculus: Integration by Parts & Limits',
                      prompt:
                        'Explain Integration by Parts (ILATE rule) with one KCET/JEE-level solved example.',
                    },
                    {
                      label: 'Physics: Gauss’s Law & Electric Flux',
                      prompt:
                        'When should I apply Gauss’s Law vs direct Coulomb integration? Give a clear comparison and 1 numerical.',
                    },
                    {
                      label: 'Operating Systems: Deadlock & Banker’s Algorithm',
                      prompt:
                        'Walk through a safety-sequence check using Banker’s Algorithm with a clean step-by-step trace.',
                    },
                  ]
              ).map((item) => (
                <button
                  key={item.label}
                  type="button"
                  disabled={sending}
                  onClick={() => handleSend(undefined, item.prompt)}
                  className="w-full text-left px-3 py-2.5 rounded-xl border border-slate-200/90 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-600 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-5 space-y-2 text-xs text-slate-600 dark:text-slate-400">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
              <BookOpen className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span>Ask Directly Anywhere</span>
            </div>
            <p className="leading-relaxed">
              Use the floating <strong>Ask Doubt</strong> button on any screen—or click <strong>Ask Doubt</strong> on any Quiz, PYQ Review, or Study Material card—to resolve doubts without leaving your current page.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
};
