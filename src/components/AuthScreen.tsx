import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarClock,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  Lock,
  Mail,
  Moon,
  Sun,
  User,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { validateRegistrationInput } from '../utils/planner';

const HERO_STUDY_IMG = '/src/assets/images/hero_editorial_study_1794995250829.jpg';
const PYQ_PAPERS_IMG = '/src/assets/images/feature_pyq_papers_1794995252430.jpg';
const MATERIAL_SYNTHESIS_IMG =
  '/src/assets/images/feature_material_synthesis_1794995250968.jpg';
const WORKSPACE_LIBRARY_IMG =
  '/src/assets/images/workspace_banner_accent_1794995253692.jpg';

export const AuthScreen: React.FC = () => {
  const {
    theme,
    setTheme,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    enterDemoMode,
  } = useStudy();

  const [tab, setTab] = useState<'login' | 'signup'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [pyqImgFailed, setPyqImgFailed] = useState(false);
  const [matImgFailed, setMatImgFailed] = useState(false);
  const [libImgFailed, setLibImgFailed] = useState(false);

  const authSectionRef = useRef<HTMLElement | null>(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const fullNameInputRef = useRef<HTMLInputElement | null>(null);

  const scrollToAuth = (targetTab: 'login' | 'signup') => {
    setTab(targetTab);
    setError(null);
    authSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.setTimeout(() => {
      if (targetTab === 'signup') {
        fullNameInputRef.current?.focus({ preventScroll: true });
      } else {
        emailInputRef.current?.focus({ preventScroll: true });
      }
    }, 350);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (tab === 'signup') {
      const validationErr = validateRegistrationInput({
        fullName,
        email,
        password,
        confirmPassword,
      });
      if (validationErr) {
        setError(validationErr);
        return;
      }
      setBusy(true);
      const res = await registerWithEmail(fullName, email, password);
      setBusy(false);
      if (!res.ok) {
        setError(res.error || 'Unable to register.');
      }
      return;
    }

    if (!email.trim() || !password) {
      setError('Please enter both your email address and password.');
      return;
    }
    setBusy(true);
    const res = await signInWithEmail(email, password);
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'Invalid credentials.');
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setBusy(true);
    const res = await signInWithGoogle();
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'Google sign-in was cancelled or failed.');
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FC] dark:bg-[#070B14] text-slate-900 dark:text-slate-100">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 h-16 border-b border-slate-200/80 dark:border-slate-800/80 bg-[#F7F8FC]/90 dark:bg-[#070B14]/90 backdrop-blur-md">
        <div className="max-w-[1280px] mx-auto h-full px-5 sm:px-8 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            SynaptiCore
          </a>

          <nav
            aria-label="Primary site navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300"
          >
            <a
              href="#capabilities"
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#pyq-engine"
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              PYQ Engine
            </a>
            <a
              href="#workflow"
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Workflow
            </a>
            <a
              href="#account-access"
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Workspace Access
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => scrollToAuth('login')}
              className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs shadow-indigo-600/20"
            >
              Sign In
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="max-w-[1280px] mx-auto px-5 sm:px-8 pt-10 pb-12 lg:pt-14 lg:pb-16 space-y-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-between gap-8 py-1">
              <div className="space-y-5">
                <p className="text-xs font-semibold tracking-wide text-indigo-700 dark:text-indigo-400">
                  Personal Study Planner &amp; Exam Preparation Platform
                </p>
                <h1 className="font-editorial text-[clamp(2.25rem,4vw,3.65rem)] font-semibold tracking-tight text-slate-900 dark:text-white leading-[1.09] [text-wrap:balance] max-w-2xl">
                  Structured clarity for every examination ahead.
                </h1>
                <p className="text-base sm:text-[1.0625rem] text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                  Unify examination countdowns, adaptive daily study schedules, uploaded PDF lecture notes, authentic previous-year question drills, and weak-chapter analytics inside one calm workspace.
                </p>
              </div>

              <div className="space-y-6">
                <div className="flex flex-wrap items-center gap-3.5">
                  <button
                    type="button"
                    onClick={() => scrollToAuth('signup')}
                    className="px-5 py-2.5 text-sm font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shadow-sm shadow-indigo-600/20"
                  >
                    <span>Create Study Account</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={enterDemoMode}
                    className="px-5 py-2.5 text-sm font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1525] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Launch Interactive Demo
                  </button>
                </div>

                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Built for KCET · JEE Main · JEE Advanced · NEET · COMEDK · GATE CS · University Semester Exams
                </p>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="relative rounded-2xl overflow-hidden border border-slate-200/80 dark:border-slate-800/90 bg-slate-900 h-full min-h-[280px] sm:min-h-[340px] shadow-[0_18px_40px_-18px_rgba(15,23,42,0.22)] dark:shadow-none">
                {!heroImgFailed ? (
                  <>
                    <img
                      src={HERO_STUDY_IMG}
                      alt="Quiet university study desk beside tall windows with textbook, brass lamp, and written schedule"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgFailed(true)}
                      className="w-full h-full object-cover lg:absolute lg:inset-0"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#070B14]/85 via-[#070B14]/20 to-transparent"
                    />
                    <div className="absolute bottom-5 left-5 right-5 text-white space-y-1">
                      <p className="font-mono text-xs text-indigo-300 tabular-nums">
                        KCET · JEE Main · GATE CS · Semester Prep
                      </p>
                      <p className="text-sm font-medium text-slate-100 leading-snug">
                        Timetable allocation, PDF note extraction, and verified PYQ sessions synced to one student record.
                      </p>
                    </div>
                  </>
                ) : (
                  <div className="w-full h-full min-h-[280px] flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-slate-900 to-indigo-950 text-white">
                    <BookOpen className="w-10 h-10 text-indigo-300 mb-3" />
                    <p className="font-editorial text-lg font-semibold">
                      Editorial Academic Workspace
                    </p>
                    <p className="text-xs text-slate-300 mt-1 max-w-xs">
                      Organize study blocks, notes, and authentic previous-year practice quizzes.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Consolidated 4-Column Platform Ledger Strip */}
          <div className="editorial-surface grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-slate-800/80">
            <div className="p-5 sm:px-6">
              <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                06+
              </p>
              <p className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-400">
                Competitive &amp; university exam catalogs
              </p>
            </div>
            <div className="p-5 sm:px-6">
              <p className="font-mono text-2xl font-semibold tabular-nums text-indigo-600 dark:text-indigo-400">
                &lt; 15s
              </p>
              <p className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-400">
                Parallel batched AI quiz preparation
              </p>
            </div>
            <div className="p-5 sm:px-6">
              <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                100%
              </p>
              <p className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-400">
                Explicit year &amp; source attribution on PYQs
              </p>
            </div>
            <div className="p-5 sm:px-6">
              <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                20 MB
              </p>
              <p className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-400">
                PDF lecture note &amp; past-paper extraction
              </p>
            </div>
          </div>
        </section>

        {/* Asymmetric Capabilities Bento */}
        <section
          id="capabilities"
          className="max-w-[1280px] mx-auto px-5 sm:px-8 py-12 lg:py-16 border-t border-slate-200/80 dark:border-slate-800/80 space-y-8"
        >
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold tracking-wide text-indigo-700 dark:text-indigo-400">
              Platform Capabilities
            </p>
            <h2 className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
              Every essential study workflow in a single coherent architecture.
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Marquee PYQ Card */}
            <article
              id="pyq-engine"
              className="lg:col-span-7 editorial-surface overflow-hidden flex flex-col justify-between"
            >
              <div className="relative aspect-[16/9] sm:aspect-[16/9] bg-slate-900 overflow-hidden">
                {!pyqImgFailed ? (
                  <>
                    <img
                      src={PYQ_PAPERS_IMG}
                      alt="Competitive mathematics and engineering examination question papers on a cool slate desk"
                      referrerPolicy="no-referrer"
                      onError={() => setPyqImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#070B14]/70 via-transparent to-transparent"
                    />
                  </>
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-800 to-indigo-950 text-indigo-300">
                    <FileCheck2 className="w-10 h-10" />
                  </div>
                )}
              </div>
              <div className="p-6 sm:p-7 space-y-3">
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  01 · Authentic Previous Year Questions · Competitive Marking (+4 / −1)
                </p>
                <h3 className="font-editorial text-xl sm:text-2xl font-semibold text-slate-900 dark:text-white">
                  Year-verified PYQ practice across exams, subjects, and chapters
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Filter by examination, subject, chapter, and single or multiple years—such as Calculus from KCET 2022 or Physics from JEE Main 2023. Every authentic question displays its exact exam and year, while supplemental practice items are strictly separated and labeled.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                  Includes PDF PYQ paper extraction, question flagging, and one-click retry on incorrect answers.
                </p>
              </div>
            </article>

            {/* PDF Material Synthesis Card */}
            <article className="lg:col-span-5 editorial-surface overflow-hidden flex flex-col justify-between">
              <div className="relative aspect-[4/3] bg-slate-900 overflow-hidden">
                {!matImgFailed ? (
                  <>
                    <img
                      src={MATERIAL_SYNTHESIS_IMG}
                      alt="Bound textbooks, tabbed lecture handouts, and stylus arranged on stone"
                      referrerPolicy="no-referrer"
                      onError={() => setMatImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#070B14]/65 via-transparent to-transparent"
                    />
                  </>
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-800 to-slate-950 text-indigo-300">
                    <FileText className="w-10 h-10" />
                  </div>
                )}
              </div>
              <div className="p-6 sm:p-7 space-y-3">
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  02 · PDF Library &amp; AI Quiz Synthesis
                </p>
                <h3 className="font-editorial text-xl font-semibold text-slate-900 dark:text-white">
                  Generate quizzes directly from your own lecture PDFs
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Upload syllabus handouts or textbook chapters, preview extracted text, and launch timed multiple-choice drills with step-by-step explanations in seconds.
                </p>
              </div>
            </article>
          </div>

          {/* Secondary Clean Hairline Split */}
          <div className="editorial-surface grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200/80 dark:divide-slate-800/80">
            <div className="p-6 sm:p-7 space-y-2.5">
              <div className="flex items-center gap-2.5 text-indigo-700 dark:text-indigo-400">
                <CalendarClock className="w-4 h-4 shrink-0" />
                <span className="text-xs font-semibold">Adaptive Study Planner</span>
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Balanced daily schedules within your real hour budget
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Automatically allocates pending topics by difficulty, priority, and target exam date into morning, afternoon, evening, or night study slots without overbooking your days.
              </p>
            </div>

            <div className="p-6 sm:p-7 space-y-2.5">
              <div className="flex items-center gap-2.5 text-indigo-700 dark:text-indigo-400">
                <BarChart3 className="w-4 h-4 shrink-0" />
                <span className="text-xs font-semibold">Mastery &amp; Weak-Chapter Analytics</span>
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Pinpoint high-leverage topics from attempt history
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Inspect weekly completed hours, subject-wise syllabus vs. accuracy breakdowns, chronological score trends, and chapter-level revision priorities derived from your real attempts.
              </p>
            </div>
          </div>
        </section>

        {/* Workflow Proof Section */}
        <section
          id="workflow"
          className="max-w-[1280px] mx-auto px-5 sm:px-8 py-12 lg:py-16 border-t border-slate-200/80 dark:border-slate-800/80 space-y-8"
        >
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
            <div className="max-w-xl space-y-2">
              <p className="text-xs font-semibold tracking-wide text-indigo-700 dark:text-indigo-400">
                Preparation Rhythm
              </p>
              <h2 className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
                From scattered syllabi to measurable exam readiness.
              </h2>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-sm">
              Every module writes to a unified personal student ledger so schedules, materials, and scores stay in sync.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="pt-5 border-t border-slate-300/80 dark:border-slate-700/80 space-y-2">
              <p className="font-mono text-xs text-indigo-600 dark:text-indigo-400 font-semibold">
                01. Anchor Exam Countdowns
              </p>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Define target dates &amp; subject weights
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Add upcoming competitive or semester exams, organize subjects into estimated topic blocks, and generate conflict-free daily tasks.
              </p>
            </div>

            <div className="pt-5 border-t border-slate-300/80 dark:border-slate-700/80 space-y-2">
              <p className="font-mono text-xs text-indigo-600 dark:text-indigo-400 font-semibold">
                02. Drill Past Papers &amp; Notes
              </p>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Practice under realistic exam scoring
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Run multi-year PYQ tests with optional negative marking, flag uncertain questions, or upload your own past-paper and lecture PDFs.
              </p>
            </div>

            <div className="pt-5 border-t border-slate-300/80 dark:border-slate-700/80 space-y-2">
              <p className="font-mono text-xs text-indigo-600 dark:text-indigo-400 font-semibold">
                03. Target Weak Chapters
              </p>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Re-practice missed items immediately
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Review every answer with explanations and year provenance, isolate missed questions into instant retry drills, and monitor score trends.
              </p>
            </div>
          </div>
        </section>

        {/* Integrated Authentication & Demo Access Section */}
        <section
          ref={authSectionRef}
          id="account-access"
          className="max-w-[1280px] mx-auto px-5 sm:px-8 py-12 lg:py-16 border-t border-slate-200/80 dark:border-slate-800/80"
        >
          <div className="editorial-surface overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
            {/* Left Atmospheric Reading Room Showcase */}
            <div className="lg:col-span-6 relative min-h-[280px] lg:min-h-[560px] bg-[#0B1120] text-white overflow-hidden flex flex-col justify-between p-7 sm:p-10">
              {!libImgFailed && (
                <img
                  src={WORKSPACE_LIBRARY_IMG}
                  alt="Quiet contemporary university library reading hall with dark timber paneling"
                  referrerPolicy="no-referrer"
                  onError={() => setLibImgFailed(true)}
                  className="absolute inset-0 w-full h-full object-cover opacity-55"
                />
              )}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#070B14] via-[#0B1120]/75 to-[#0B1120]/55"
              />

              <div className="relative z-10 space-y-3 max-w-md">
                <p className="font-mono text-xs text-indigo-300">
                  Student Workspace Access
                </p>
                <h2 className="font-editorial text-2xl sm:text-3xl font-semibold leading-tight text-white [text-wrap:balance]">
                  Enter your personal study environment.
                </h2>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Sign in with your account or Google to sync exams, PDFs, and quiz records across sessions—or inspect the complete platform immediately via Interactive Demo Mode.
                </p>
              </div>

              <div className="relative z-10 pt-8 border-t border-white/15 grid grid-cols-2 gap-4 text-xs text-slate-300">
                <div>
                  <p className="font-semibold text-white">Cloud-Scoped Accounts</p>
                  <p className="mt-1 text-slate-400 leading-relaxed">
                    Schedules, uploaded PDFs, and quiz history stay private to your student ID.
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-white">Zero-Setup Demo</p>
                  <p className="mt-1 text-slate-400 leading-relaxed">
                    Explore preloaded CS Engineering subjects, tasks, and PYQ drills in one click.
                  </p>
                </div>
              </div>
            </div>

            {/* Right Sign In / Registration Form */}
            <div className="lg:col-span-6 p-6 sm:p-10 lg:p-12 flex flex-col justify-center bg-white dark:bg-[#0E1525]">
              <div className="w-full max-w-[430px] mx-auto space-y-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <h3 className="font-editorial text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                      {tab === 'login' ? 'Welcome back' : 'Create your account'}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                      {tab === 'login'
                        ? 'Sign in to continue to your planner and quiz history.'
                        : 'Set up your personal academic workspace in moments.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                    aria-label={
                      theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
                    }
                    className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                  >
                    {theme === 'dark' ? (
                      <Sun className="w-4 h-4" />
                    ) : (
                      <Moon className="w-4 h-4" />
                    )}
                  </button>
                </div>

                <div
                  role="tablist"
                  aria-label="Authentication mode"
                  className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl border border-slate-200/70 dark:border-slate-800"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'login'}
                    onClick={() => {
                      setTab('login');
                      setError(null);
                    }}
                    className={`py-2 px-3 text-sm font-medium rounded-lg transition-all duration-150 cursor-pointer whitespace-nowrap ${
                      tab === 'login'
                        ? 'bg-white dark:bg-[#182238] text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'signup'}
                    onClick={() => {
                      setTab('signup');
                      setError(null);
                    }}
                    className={`py-2 px-3 text-sm font-medium rounded-lg transition-all duration-150 cursor-pointer whitespace-nowrap ${
                      tab === 'signup'
                        ? 'bg-white dark:bg-[#182238] text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Register
                  </button>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 p-3.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-sm text-red-800 dark:text-red-200"
                  >
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                  {tab === 'signup' && (
                    <div>
                      <label
                        htmlFor="auth-fullname"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        Full name
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          ref={fullNameInputRef}
                          id="auth-fullname"
                          type="text"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Aarav Mehta"
                          required
                          className="editorial-input w-full pl-10 pr-3.5 py-2.5 text-sm placeholder:text-slate-400"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="auth-email"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Email address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        ref={emailInputRef}
                        id="auth-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="student@university.edu"
                        required
                        className="editorial-input w-full pl-10 pr-3.5 py-2.5 text-sm placeholder:text-slate-400"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="auth-password"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        required
                        className="editorial-input w-full pl-10 pr-10 py-2.5 text-sm placeholder:text-slate-400"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {tab === 'signup' && (
                    <div>
                      <label
                        htmlFor="auth-confirm-password"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        Confirm password
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="auth-confirm-password"
                          type={showPassword ? 'text' : 'password'}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter password"
                          required
                          className="editorial-input w-full pl-10 pr-3.5 py-2.5 text-sm placeholder:text-slate-400"
                        />
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 px-4 text-sm font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 active:scale-[0.99] disabled:opacity-60 transition-all duration-150 cursor-pointer whitespace-nowrap shadow-sm shadow-indigo-600/20"
                  >
                    {busy
                      ? 'Please wait...'
                      : tab === 'login'
                        ? 'Sign In'
                        : 'Create Account'}
                  </button>
                </form>

                <div className="relative flex items-center py-0.5">
                  <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                  <span className="px-3 text-xs text-slate-500 dark:text-slate-400">or</span>
                  <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={handleGoogle}
                    disabled={busy}
                    className="w-full py-2.5 px-4 text-sm font-medium rounded-xl border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-[#090E1A] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors flex items-center justify-center gap-2.5 cursor-pointer whitespace-nowrap"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                      />
                    </svg>
                    <span>Continue with Google</span>
                  </button>

                  <button
                    type="button"
                    onClick={enterDemoMode}
                    className="w-full py-2.5 px-4 text-sm font-medium rounded-xl border border-indigo-200 dark:border-indigo-900/70 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 hover:bg-indigo-100/80 dark:hover:bg-indigo-900/50 transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <span>Launch Interactive Student Demo</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Architectural Footer */}
      <footer className="border-t border-slate-200/80 dark:border-slate-800/80 py-8">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
              SynaptiCore
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Private per-student workspace · Study schedules, notes, and quiz attempts stay scoped to your account.
            </span>
          </div>
          <div className="flex items-center gap-5 shrink-0">
            <a href="#capabilities" className="hover:text-slate-900 dark:hover:text-white">
              Capabilities
            </a>
            <a href="#pyq-engine" className="hover:text-slate-900 dark:hover:text-white">
              PYQ Engine
            </a>
            <a href="#account-access" className="hover:text-slate-900 dark:hover:text-white">
              Sign In
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
