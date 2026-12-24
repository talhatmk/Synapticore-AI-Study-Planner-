import type {
  FlashcardDeck,
  FlashcardFocusMode,
  FlashcardItem,
} from '../types/study';

export type FlashcardStudyFilter = 'all' | 'review' | 'unseen';

export interface DeckMasteryStats {
  totalCards: number;
  masteredCount: number;
  reviewCount: number;
  unseenCount: number;
  masteryPercent: number;
}

export function computeDeckMasteryStats(deck: Pick<FlashcardDeck, 'cards' | 'masteredCardIds' | 'reviewCardIds'>): DeckMasteryStats {
  const cardIds = new Set(deck.cards.map((c) => c.id));
  const totalCards = deck.cards.length;
  const masteredSet = new Set((deck.masteredCardIds || []).filter((id) => cardIds.has(id)));
  const reviewSet = new Set(
    (deck.reviewCardIds || []).filter((id) => cardIds.has(id) && !masteredSet.has(id)),
  );
  const masteredCount = masteredSet.size;
  const reviewCount = reviewSet.size;
  const unseenCount = Math.max(0, totalCards - masteredCount - reviewCount);
  const masteryPercent = totalCards > 0 ? Math.round((masteredCount / totalCards) * 100) : 0;

  return {
    totalCards,
    masteredCount,
    reviewCount,
    unseenCount,
    masteryPercent,
  };
}

export function applyCardRecallDecision(
  deck: Pick<FlashcardDeck, 'cards' | 'masteredCardIds' | 'reviewCardIds'>,
  cardId: string,
  decision: 'mastered' | 'review',
): { masteredCardIds: string[]; reviewCardIds: string[] } {
  const validIds = new Set(deck.cards.map((c) => c.id));
  const mastered = new Set((deck.masteredCardIds || []).filter((id) => validIds.has(id)));
  const review = new Set((deck.reviewCardIds || []).filter((id) => validIds.has(id)));

  if (!validIds.has(cardId)) {
    return {
      masteredCardIds: Array.from(mastered),
      reviewCardIds: Array.from(review),
    };
  }

  if (decision === 'mastered') {
    mastered.add(cardId);
    review.delete(cardId);
  } else {
    review.add(cardId);
    mastered.delete(cardId);
  }

  return {
    masteredCardIds: Array.from(mastered).slice(0, 30),
    reviewCardIds: Array.from(review).slice(0, 30),
  };
}

export function buildStudyQueue(
  cards: FlashcardItem[],
  masteredCardIds: string[],
  reviewCardIds: string[],
  filter: FlashcardStudyFilter,
  shuffle = false,
): FlashcardItem[] {
  const masteredSet = new Set(masteredCardIds || []);
  const reviewSet = new Set(reviewCardIds || []);

  let filtered: FlashcardItem[];
  if (filter === 'review') {
    filtered = cards.filter((c) => reviewSet.has(c.id) && !masteredSet.has(c.id));
  } else if (filter === 'unseen') {
    filtered = cards.filter((c) => !masteredSet.has(c.id) && !reviewSet.has(c.id));
  } else {
    filtered = [...cards];
  }

  if (!shuffle || filtered.length <= 1) {
    return filtered;
  }

  const copy = [...filtered];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export function formatFocusModeLabel(mode?: FlashcardFocusMode): string {
  switch (mode) {
    case 'key_concepts':
      return 'Core Concepts & Formulas';
    case 'definitions':
      return 'Definitions & Terminology';
    case 'exam_traps':
      return 'Exam Traps & Edge Cases';
    default:
      return 'Balanced Active Recall';
  }
}
