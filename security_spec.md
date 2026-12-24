# SynaptiCore Firestore Security Specification

## 1. Data Invariants
1. Every document in `/users/{userId}` and its subcollections (`exams`, `subjects`, `topics`, `tasks`, `materials`, `pyqSources`, `pyqQuestions`, `quizzes`, `quizAttempts`, `performanceRecords`, `notifications`, `doubtMessages`, `flashcardDecks`) is strictly owned by `{userId}`.
2. Cross-user reads, writes, lists, or deletes are unconditionally denied.
3. All document IDs (`userId`, `examId`, `subjectId`, `topicId`, `taskId`, `materialId`, `sourceId`, `questionId`, `quizId`, `attemptId`, `recordId`, `notificationId`, `messageId`, `deckId`) must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` characters.
4. On `create`, `userId` (or `uid` on `/users/{userId}`) in payload must match `request.auth.uid`, and `keys().hasOnly(...)` blocks shadow fields.
5. On `update`, `userId`, `id`, and `createdAt` are immutable (`cards` is also immutable on `FlashcardDeck`); `affectedKeys().hasOnly(...)` restricts writable fields per action.
6. `Quiz`, `PyqQuestion`, `QuizAttempt`, `PerformanceRecord`, and `DoubtMessage` documents are append-only immutable academic records (`allow update: if false`).
7. All strings enforce explicit `.size()` bounds and arrays (`questions`, `answers`, `options`, `selectedYears`, `markedForReviewIds`, `weakTopics`, `topicBreakdown`, `cards`, `masteredCardIds`, `reviewCardIds`) enforce strict `.size()` bounds (up to 50 items for quizzes/attempts; 1..30 cards for `flashcardDecks`).

## 2. Adversarial Payloads ("Dirty Dozen")
1. **Unauthenticated read on `/users/u1`**: `auth: null` -> `PERMISSION_DENIED`.
2. **Cross-user profile read (`/users/u2` by `u1`)**: `auth.uid: "u1"` -> `PERMISSION_DENIED`.
3. **Cross-user subcollection list (`/users/u2/pyqQuestions` by `u1`)**: `auth.uid: "u1"` -> `PERMISSION_DENIED`.
4. **UID spoofing on PYQ question create (`userId: "u2"` inside `/users/u1/pyqQuestions/q1`)**: `auth.uid: "u1"` -> `PERMISSION_DENIED`.
5. **Shadow field injection (`isAdmin: true` on `/users/u1`)**: `auth.uid: "u1"` -> `PERMISSION_DENIED`.
6. **Oversized path ID (`questionId` > 128 chars)**: -> `PERMISSION_DENIED`.
7. **Oversized string field (`questionText` > 2000 chars on PyqQuestion)**: -> `PERMISSION_DENIED`.
8. **Type poisoning (`correctIndex: "A"` instead of integer 0..3)**: -> `PERMISSION_DENIED`.
9. **Immutable `createdAt` tampering on exam update**: -> `PERMISSION_DENIED`.
10. **Immutable `QuizAttempt` / `PerformanceRecord` score modification after submission**: -> `PERMISSION_DENIED`.
11. **Unbounded array injection (`questions` > 50 items on quiz or `options` != 4 on PyqQuestion)**: -> `PERMISSION_DENIED`.
12. **Blanket catch-all write (`/arbitrary/doc`)**: -> `PERMISSION_DENIED`.
