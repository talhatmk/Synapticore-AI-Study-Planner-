import React, { useState } from 'react';
import { StudyProvider, useStudy } from './context/StudyContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { AppShell } from './components/AppShell';
import { DashboardView } from './components/DashboardView';
import { PlannerView } from './components/PlannerView';
import { ExamsView } from './components/ExamsView';
import { SubjectsView } from './components/SubjectsView';
import { MaterialsView } from './components/MaterialsView';
import { PyqQuizView } from './components/PyqQuizView';
import { QuizView } from './components/QuizView';
import { HistoryView } from './components/HistoryView';
import { AnalyticsView } from './components/AnalyticsView';
import { NotificationsView } from './components/NotificationsView';
import { ProfileSettingsView } from './components/ProfileSettingsView';
import { DoubtTutorView } from './components/DoubtTutorView';
import { FlashcardsView } from './components/FlashcardsView';
import type { NavSection, Quiz, StudyMaterial } from './types/study';

const SynaptiCoreRouter: React.FC = () => {
  const { mode } = useStudy();
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [quizMaterial, setQuizMaterial] = useState<StudyMaterial | null>(null);
  const [flashcardMaterial, setFlashcardMaterial] = useState<StudyMaterial | null>(null);
  const [pendingPyqQuiz, setPendingPyqQuiz] = useState<Quiz | null>(null);

  if (mode === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8FC] dark:bg-[#070B14] text-slate-600 dark:text-slate-400 text-sm font-display">
        Loading SynaptiCore workspace...
      </div>
    );
  }

  if (mode === 'unauthenticated') {
    return <AuthScreen />;
  }

  const handleSelectMaterialForQuiz = (material: StudyMaterial) => {
    setQuizMaterial(material);
    setActiveSection('quiz');
  };

  const handleSelectMaterialForFlashcards = (material: StudyMaterial) => {
    setFlashcardMaterial(material);
    setActiveSection('flashcards');
  };

  const handleLaunchRetryQuiz = (quiz: Quiz) => {
    setPendingPyqQuiz(quiz);
    setActiveSection('pyq');
  };

  return (
    <AppShell activeSection={activeSection} onNavigate={setActiveSection}>
      {activeSection === 'dashboard' && (
        <DashboardView onNavigate={setActiveSection} />
      )}
      {activeSection === 'planner' && <PlannerView />}
      {activeSection === 'exams' && <ExamsView />}
      {activeSection === 'subjects' && <SubjectsView />}
      {activeSection === 'materials' && (
        <MaterialsView
          onSelectMaterialForQuiz={handleSelectMaterialForQuiz}
          onSelectMaterialForFlashcards={handleSelectMaterialForFlashcards}
        />
      )}
      {activeSection === 'doubts' && <DoubtTutorView />}
      {activeSection === 'pyq' && (
        <PyqQuizView
          pendingLaunchQuiz={pendingPyqQuiz}
          onClearPendingQuiz={() => setPendingPyqQuiz(null)}
          onGoToHistory={() => setActiveSection('history')}
        />
      )}
      {activeSection === 'quiz' && (
        <QuizView
          preselectedMaterial={quizMaterial}
          onClearPreselected={() => setQuizMaterial(null)}
          onGoToMaterials={() => setActiveSection('materials')}
          onGoToHistory={() => setActiveSection('history')}
        />
      )}
      {activeSection === 'flashcards' && (
        <FlashcardsView
          preselectedMaterial={flashcardMaterial}
          onClearPreselected={() => setFlashcardMaterial(null)}
          onGoToMaterials={() => setActiveSection('materials')}
        />
      )}
      {activeSection === 'history' && (
        <HistoryView
          onGoToQuiz={() => setActiveSection('quiz')}
          onGoToPyqQuiz={() => setActiveSection('pyq')}
          onLaunchRetryQuiz={handleLaunchRetryQuiz}
        />
      )}
      {activeSection === 'analytics' && <AnalyticsView />}
      {activeSection === 'notifications' && <NotificationsView />}
      {(activeSection === 'profile' || activeSection === 'settings') && (
        <ProfileSettingsView section={activeSection} />
      )}
    </AppShell>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <StudyProvider>
        <SynaptiCoreRouter />
      </StudyProvider>
    </ErrorBoundary>
  );
}
