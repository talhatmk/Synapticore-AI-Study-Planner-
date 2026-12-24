import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpenCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Lightbulb,
  MessageCircleQuestion,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Shuffle,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import type {
  FlashcardDeck,
  FlashcardFocusMode,
  FlashcardItem,
  StudyMaterial,
} from '../types/study';
import {
  buildStudyQueue,
  computeDeckMasteryStats,
  formatFocusModeLabel,
  type FlashcardStudyFilter,
} from '../utils/flashcards';

interface FlashcardsViewProps {
  preselectedMaterial: StudyMaterial | null;
  onClearPreselected: () => void;
  onGoToMaterials: () => void;
}

export const FlashcardsView: React.FC<FlashcardsViewProps> = ({
  preselectedMaterial,
  onClearPreselected,
  onGoToMaterials,
}) => {
  const {
    materials,
    flashcardDecks,
    generateFlashcardsFromMaterial,
    recordFlashcardDecision,
    resetFlashcardDeckProgress,
    deleteFlashcardDeck,
    openDoubtDrawer,
  } = useStudy();

  const [stage, setStage] = useState<'library' | 'study'>('library');

  // Generator state
  const [selectedMaterialId, setSelectedMaterialId] = useState(
    preselectedMaterial?.id || materials[0]?.id || '',
  );
  const [deckTitle, setDeckTitle] = useState('');
  const [cardCount, setCardCount] = useState(10);
  const [focusMode, setFocusMode] = useState<FlashcardFocusMode>('mixed');
  const [generating, setGenerating] = useState(false);
  const [generatingElapsed, setGeneratingElapsed] = useState(0);
  const [genError, setGenError] = useState<string | null>(null);

  // Active Recall study session state
  const [activeDeckId, setActiveDeckId] = useState<string | null>(null);
  const [studyFilter, setStudyFilter] = useState<FlashcardStudyFilter>('all');
  const [studyQueue, setStudyQueue] = useState<FlashcardItem[]>([]);
  const [cardIndex, setCardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [sessionDone, setSessionDone] = useState(false);
  const [sessionStats, setSessionStats] = useState<{ mastered: number; review: number }>({
    mastered: 0,
    review: 0,
  });

  useEffect(() => {
    if (preselectedMaterial) {
      setSelectedMaterialId(preselectedMaterial.id);
      setDeckTitle(`${preselectedMaterial.title} — Flashcards`);
      setStage('library');
      onClearPreselected();
    }
  }, [preselectedMaterial, onClearPreselected]);

  useEffect(() => {
    if (!selectedMaterialId && materials.length > 0) {
      setSelectedMaterialId(materials[0].id);
    }
  }, [materials, selectedMaterialId]);

  useEffect(() => {
    if (!generating) {
      setGeneratingElapsed(0);
      return;
    }
    const timer = window.setInterval(() => {
      setGeneratingElapsed((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [generating]);

  const sortedDecks = useMemo(
    () =>
      [...flashcardDecks].sort((a, b) =>
        (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt),
      ),
    [flashcardDecks],
  );

  const activeDeck = useMemo(
    () => sortedDecks.find((d) => d.id === activeDeckId) || null,
    [sortedDecks, activeDeckId],
  );

  const launchDeckSession = useCallback(
    (
      deck: FlashcardDeck,
      filter: FlashcardStudyFilter = 'all',
      shuffle = false,
    ) => {
      const queue = buildStudyQueue(
        deck.cards,
        deck.masteredCardIds || [],
        deck.reviewCardIds || [],
        filter,
        shuffle,
      );
      setActiveDeckId(deck.id);
      setStudyFilter(filter);
      setStudyQueue(queue);
      setCardIndex(0);
      setIsFlipped(false);
      setShowHint(false);
      setSessionDone(false);
      setSessionStats({ mastered: 0, review: 0 });
      setStage('study');
    },
    [],
  );

  const handleGenerate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setGenError(null);

    const mat = materials.find((m) => m.id === selectedMaterialId) || materials[0];
    if (!mat) {
      setGenError('Please upload or select a PDF study material first.');
      return;
    }

    setGenerating(true);
    try {
      const deck = await generateFlashcardsFromMaterial({
        material: mat,
        cardCount,
        focusMode,
        title: deckTitle.trim() || `${mat.title} — Flashcards`,
      });
      setDeckTitle('');
      launchDeckSession(deck, 'all', false);
    } catch (err) {
      setGenError(
        err instanceof Error
          ? err.message
          : 'Could not generate flashcards right now. Please retry.',
      );
    } finally {
      setGenerating(false);
    }
  };

  const currentCard = studyQueue[cardIndex] || null;

  const handleFlip = useCallback(() => {
    setIsFlipped((prev) => !prev);
  }, []);

  const handleDecision = useCallback(
    async (decision: 'mastered' | 'review') => {
      if (!activeDeck || !currentCard) return;
      await recordFlashcardDecision(activeDeck, currentCard.id, decision);
      setSessionStats((prev) => ({
        mastered: prev.mastered + (decision === 'mastered' ? 1 : 0),
        review: prev.review + (decision === 'review' ? 1 : 0),
      }));

      if (cardIndex + 1 < studyQueue.length) {
        setCardIndex((prev) => prev + 1);
        setIsFlipped(false);
        setShowHint(false);
      } else {
        setSessionDone(true);
      }
    },
    [activeDeck, cardIndex, currentCard, recordFlashcardDecision, studyQueue.length],
  );

  const handleStep = useCallback(
    (delta: -1 | 1) => {
      if (studyQueue.length === 0) return;
      const next = cardIndex + delta;
      if (next < 0 || next >= studyQueue.length) return;
      setCardIndex(next);
      setIsFlipped(false);
      setShowHint(false);
    },
    [cardIndex, studyQueue.length],
  );

  useEffect(() => {
    if (stage !== 'study' || sessionDone || !currentCard) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        handleFlip();
      } else if (e.key === '1' || e.key === 'ArrowLeft') {
        e.preventDefault();
        void handleDecision('review');
      } else if (e.key === '2' || e.key === 'ArrowRight') {
        e.preventDefault();
        void handleDecision('mastered');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentCard, handleDecision, handleFlip, sessionDone, stage]);

  // --- STAGE 2: DEDICATED ACTIVE RECALL MODE ---
  if (stage === 'study' && activeDeck) {
    const mastery = computeDeckMasteryStats(activeDeck);
    const isCardMastered =
      currentCard && (activeDeck.masteredCardIds || []).includes(currentCard.id);
    const isCardReview =
      currentCard && (activeDeck.reviewCardIds || []).includes(currentCard.id);

    return (
      <div className="space-y-6">
        {/* Session Header & Filter Controls */}
        <section className="editorial-surface p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <button
                type="button"
                onClick={() => setStage('library')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>All Flashcard Decks</span>
              </button>
              <h2 className="font-editorial text-xl sm:text-2xl font-semibold text-slate-900 dark:text-white truncate">
                {activeDeck.title}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {activeDeck.subjectName || 'General'} · Source: {activeDeck.materialTitle} ·{' '}
                {formatFocusModeLabel(activeDeck.focusMode)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => launchDeckSession(activeDeck, studyFilter, true)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>Shuffle</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  await resetFlashcardDeckProgress(activeDeck);
                  launchDeckSession(
                    { ...activeDeck, masteredCardIds: [], reviewCardIds: [] },
                    'all',
                    false,
                  );
                }}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Progress</span>
              </button>
            </div>
          </div>

          {/* Mastery Bar + Queue Filter Tabs */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex-1 max-w-md space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-600 dark:text-slate-400">
                  Deck Mastery
                </span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {mastery.masteredCount}/{mastery.totalCards} mastered ({mastery.masteryPercent}%)
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-indigo-600 dark:bg-indigo-500 transition-all duration-300"
                  style={{ width: `${mastery.masteryPercent}%` }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Card filter">
              {(
                [
                  { id: 'all', label: `All Cards (${mastery.totalCards})` },
                  { id: 'review', label: `Needs Review (${mastery.reviewCount})` },
                  { id: 'unseen', label: `Unstudied (${mastery.unseenCount})` },
                ] as Array<{ id: FlashcardStudyFilter; label: string }>
              ).map((tab) => {
                const active = studyFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => launchDeckSession(activeDeck, tab.id, false)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-indigo-600 text-white'
                        : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Empty Filter Queue State */}
        {studyQueue.length === 0 ? (
          <section className="editorial-surface p-10 text-center space-y-4">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 dark:text-emerald-400 mx-auto" />
            <div className="space-y-1">
              <h3 className="font-editorial text-lg font-semibold text-slate-900 dark:text-white">
                {studyFilter === 'review'
                  ? 'No cards flagged for review'
                  : 'All cards have been studied'}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Switch back to All Cards to run another full active-recall pass.
              </p>
            </div>
            <button
              type="button"
              onClick={() => launchDeckSession(activeDeck, 'all', false)}
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
            >
              Study All Cards ({mastery.totalCards})
            </button>
          </section>
        ) : sessionDone ? (
          /* Session Summary Screen */
          <section className="editorial-surface p-8 text-center space-y-6">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
              <BookOpenCheck className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-editorial text-2xl font-semibold text-slate-900 dark:text-white">
                Active Recall Pass Complete
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                You reviewed <span className="font-mono font-semibold">{studyQueue.length}</span>{' '}
                cards in this session.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-xl mx-auto text-left">
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
                <p className="text-xs text-slate-500 dark:text-slate-400">Marked Mastered</p>
                <p className="font-mono text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                  {sessionStats.mastered}
                </p>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
                <p className="text-xs text-slate-500 dark:text-slate-400">Needs Review</p>
                <p className="font-mono text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-1">
                  {sessionStats.review}
                </p>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
                <p className="text-xs text-slate-500 dark:text-slate-400">Overall Mastery</p>
                <p className="font-mono text-xl font-bold tabular-nums text-indigo-600 dark:text-indigo-400 mt-1">
                  {mastery.masteryPercent}%
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              {mastery.reviewCount > 0 && (
                <button
                  type="button"
                  onClick={() => launchDeckSession(activeDeck, 'review', true)}
                  className="px-4 py-2 text-sm font-semibold rounded-lg bg-amber-600 text-white hover:bg-amber-700 inline-flex items-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Drill Needs Review ({mastery.reviewCount})</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => launchDeckSession(activeDeck, 'all', true)}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 inline-flex items-center gap-2 cursor-pointer"
              >
                <Shuffle className="w-4 h-4" />
                <span>Shuffle & Practice Again</span>
              </button>
              <button
                type="button"
                onClick={() => setStage('library')}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Back to Decks
              </button>
            </div>
          </section>
        ) : (
          /* Interactive Active Recall Card Stage */
          currentCard && (
            <section className="space-y-4">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 px-1">
                <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300">
                  Card {cardIndex + 1} of {studyQueue.length}
                </span>
                <span>
                  {currentCard.topicTag} ·{' '}
                  <span className="capitalize">{currentCard.difficulty}</span>
                  {isCardMastered
                    ? ' · Mastered'
                    : isCardReview
                      ? ' · Flagged for review'
                      : ''}
                </span>
              </div>

              {/* Card Canvas */}
              <div
                role="button"
                tabIndex={0}
                aria-label={
                  isFlipped
                    ? 'Flashcard answer shown. Click or press Space to view prompt.'
                    : 'Flashcard prompt shown. Click or press Space to reveal answer.'
                }
                onClick={handleFlip}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleFlip();
                  }
                }}
                className={`editorial-surface p-6 sm:p-10 min-h-[300px] sm:min-h-[340px] flex flex-col justify-between transition-colors cursor-pointer select-none shadow-[0_2px_8px_rgba(15,23,42,0.04)] ${
                  isFlipped
                    ? 'border-indigo-300 dark:border-indigo-700/80 bg-indigo-50/35 dark:bg-indigo-950/20'
                    : 'hover:border-indigo-300 dark:hover:border-indigo-700/70'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold tracking-wide uppercase text-indigo-600 dark:text-indigo-400">
                    {isFlipped ? 'Answer & Key Explanation' : 'Active Recall Prompt'}
                  </span>
                  <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() =>
                        openDoubtDrawer({
                          subjectName: activeDeck.subjectName,
                          materialId: activeDeck.materialId,
                          contextLabel: `Flashcard: ${currentCard.topicTag}`,
                          prompt: `Can you explain this flashcard concept further?\n\nPrompt: ${currentCard.front}\nAnswer: ${currentCard.back}`,
                        })
                      }
                      className="px-2.5 py-1 text-xs font-medium rounded-lg border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <MessageCircleQuestion className="w-3.5 h-3.5" />
                      <span>Ask Doubt</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleFlip}
                      className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>Flip</span>
                    </button>
                  </div>
                </div>

                <div className="my-auto py-8 max-w-2xl mx-auto text-center space-y-4">
                  {!isFlipped ? (
                    <>
                      <p className="font-editorial text-xl sm:text-2xl font-semibold text-slate-900 dark:text-white leading-snug">
                        {currentCard.front}
                      </p>
                      {currentCard.hint && (
                        <div className="pt-2" onClick={(e) => e.stopPropagation()}>
                          {showHint ? (
                            <p className="inline-flex items-center gap-1.5 text-sm text-amber-700 dark:text-amber-300 bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 px-3.5 py-2 rounded-lg">
                              <Lightbulb className="w-4 h-4 shrink-0" />
                              <span>{currentCard.hint}</span>
                            </p>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setShowHint(true)}
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                            >
                              <HelpCircle className="w-3.5 h-3.5" />
                              <span>Need a hint?</span>
                            </button>
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        {currentCard.front}
                      </p>
                      <p className="font-display text-base sm:text-lg font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                        {currentCard.back}
                      </p>
                    </>
                  )}
                </div>

                <div className="flex items-center justify-between text-xs text-slate-400 dark:text-slate-500">
                  <span>Click card or press Space to flip</span>
                  <span>Keys: 1 = Needs Review · 2 = Mastered</span>
                </div>
              </div>

              {/* Recall Grading & Navigation Controls */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={cardIndex === 0}
                    onClick={() => handleStep(-1)}
                    className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Previous</span>
                  </button>
                  <button
                    type="button"
                    disabled={cardIndex + 1 >= studyQueue.length}
                    onClick={() => handleStep(1)}
                    className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <span>Skip</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleDecision('review')}
                    className="flex-1 sm:flex-none px-4 py-2.5 text-sm font-semibold rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/35 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-950/60 inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Needs Review</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDecision('mastered')}
                    className="flex-1 sm:flex-none px-4 py-2.5 text-sm font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Got It · Mastered</span>
                  </button>
                </div>
              </div>
            </section>
          )
        )}
      </div>
    );
  }

  // --- STAGE 1: DECK GENERATOR & SAVED LIBRARY ---
  return (
    <div className="space-y-6">
      {/* Generate Flashcards from PDF Material */}
      <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-5">
        <div>
          <h2 className="font-editorial text-xl font-semibold text-slate-900 dark:text-white">
            Generate Active Recall Flashcards
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Automatically extract high-yield recall prompts, hints, and concise answers from any uploaded PDF study material.
          </p>
        </div>

        {materials.length === 0 ? (
          <div className="py-10 text-center space-y-3 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
            <BookOpenCheck className="w-9 h-9 text-slate-400 mx-auto" />
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Upload a PDF in Study Materials first to automatically create active-recall flashcards.
            </p>
            <button
              type="button"
              onClick={onGoToMaterials}
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
            >
              Go to Study Materials
            </button>
          </div>
        ) : (
          <form onSubmit={handleGenerate} className="space-y-4">
            {genError && (
              <div
                role="alert"
                className="p-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-sm text-red-800 dark:text-red-200"
              >
                <span className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{genError}</span>
                </span>
                <button
                  type="button"
                  onClick={() => void handleGenerate()}
                  disabled={generating}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 shrink-0 cursor-pointer"
                >
                  Retry Generation
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-5">
                <label
                  htmlFor="fc-material"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Source PDF Study Material
                </label>
                <select
                  id="fc-material"
                  value={selectedMaterialId}
                  onChange={(e) => setSelectedMaterialId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {materials.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title} ({m.subjectName || 'General'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-4">
                <label
                  htmlFor="fc-title"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Deck Title (optional)
                </label>
                <input
                  id="fc-title"
                  type="text"
                  value={deckTitle}
                  onChange={(e) => setDeckTitle(e.target.value)}
                  placeholder="Auto-named from selected material"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="md:col-span-3">
                <label
                  htmlFor="fc-count"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Number of Cards
                </label>
                <select
                  id="fc-count"
                  value={cardCount}
                  onChange={(e) => setCardCount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {[6, 10, 15, 20].map((n) => (
                    <option key={n} value={n}>
                      {n} Flashcards
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-8">
                <label
                  htmlFor="fc-focus"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Recall Focus Mode
                </label>
                <select
                  id="fc-focus"
                  value={focusMode}
                  onChange={(e) => setFocusMode(e.target.value as FlashcardFocusMode)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="mixed">Balanced Active Recall (Concepts, Formulas & Traps)</option>
                  <option value="key_concepts">Core Concepts, Mechanisms & Formulas</option>
                  <option value="definitions">Academic Definitions & Terminology</option>
                  <option value="exam_traps">Subtle Distinctions & Common Exam Traps</option>
                </select>
              </div>

              <div className="md:col-span-4 flex items-end">
                <button
                  type="submit"
                  disabled={generating}
                  className="w-full py-2.5 px-4 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {generating
                      ? `Generating Cards (${generatingElapsed}s)...`
                      : 'Generate Flashcards'}
                  </span>
                </button>
              </div>
            </div>
          </form>
        )}
      </section>

      {/* Saved Flashcard Decks Library */}
      <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="font-editorial text-lg font-semibold text-slate-900 dark:text-white">
              Your Active Recall Decks
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Resume any deck, drill cards flagged for review, or track mastery across subjects.
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {sortedDecks.length} {sortedDecks.length === 1 ? 'deck' : 'decks'} saved
          </span>
        </div>

        {sortedDecks.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <BookOpenCheck className="w-9 h-9 text-slate-400 mx-auto" />
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No flashcard decks generated yet. Choose a PDF study material above to create your first deck.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {sortedDecks.map((deck) => {
              const stats = computeDeckMasteryStats(deck);
              return (
                <article
                  key={deck.id}
                  className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {deck.subjectName || 'General'} ·{' '}
                      <span className="font-mono tabular-nums">{stats.totalCards} cards</span> ·{' '}
                      {formatFocusModeLabel(deck.focusMode)}
                    </p>
                    <h4 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                      {deck.title}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                      From: {deck.materialTitle}
                    </p>
                  </div>

                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500 dark:text-slate-400">
                          {stats.reviewCount > 0
                            ? `${stats.reviewCount} flagged for review`
                            : 'Ready for recall'}
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                          {stats.masteredCount}/{stats.totalCards} mastered ({stats.masteryPercent}%)
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-indigo-600 dark:bg-indigo-500 transition-all duration-300"
                          style={{ width: `${stats.masteryPercent}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => launchDeckSession(deck, 'all', false)}
                          className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <BookOpenCheck className="w-3.5 h-3.5" />
                          <span>Practice Recall</span>
                        </button>
                        {stats.reviewCount > 0 && (
                          <button
                            type="button"
                            onClick={() => launchDeckSession(deck, 'review', false)}
                            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-950/40 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Review Missed ({stats.reviewCount})</span>
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void deleteFlashcardDeck(deck.id)}
                        aria-label={`Delete ${deck.title}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
