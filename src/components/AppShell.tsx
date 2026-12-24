import React, { useState } from 'react';
import {
  LayoutDashboard,
  CalendarClock,
  GraduationCap,
  Layers,
  FileText,
  BrainCircuit,
  History,
  BarChart3,
  Bell,
  User,
  Settings,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  BookOpen,
  BookOpenCheck,
  FileCheck2,
  MessageCircleQuestion,
  WifiOff,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import type { NavSection } from '../types/study';
import { DoubtChatbotWidget } from './DoubtChatbotWidget';
import { PWAInstallButton } from './PWAInstallButton';

interface NavItem {
  id: NavSection;
  label: string;
  group: 'study' | 'assess' | 'account';
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', group: 'study', icon: LayoutDashboard },
  { id: 'planner', label: 'Study Planner', group: 'study', icon: CalendarClock },
  { id: 'exams', label: 'Examinations', group: 'study', icon: GraduationCap },
  { id: 'subjects', label: 'Subjects', group: 'study', icon: Layers },
  { id: 'materials', label: 'Study Materials', group: 'study', icon: FileText },
  { id: 'doubts', label: 'Doubt Solver', group: 'study', icon: MessageCircleQuestion },
  { id: 'pyq', label: 'PYQ Quiz', group: 'assess', icon: FileCheck2 },
  { id: 'quiz', label: 'AI Quiz', group: 'assess', icon: BrainCircuit },
  { id: 'flashcards', label: 'Flashcards', group: 'assess', icon: BookOpenCheck },
  { id: 'history', label: 'Quiz History', group: 'assess', icon: History },
  { id: 'analytics', label: 'Analytics', group: 'assess', icon: BarChart3 },
  { id: 'notifications', label: 'Notifications', group: 'account', icon: Bell },
  { id: 'profile', label: 'Profile', group: 'account', icon: User },
  { id: 'settings', label: 'Settings', group: 'account', icon: Settings },
];

interface AppShellProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeSection,
  onNavigate,
  children,
}) => {
  const {
    profile,
    theme,
    setTheme,
    notifications,
    logout,
    mode,
    isOnline,
    pendingSyncCount,
  } = useStudy();
  const [mobileOpen, setMobileOpen] = useState(false);

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const activeItem = NAV_ITEMS.find((i) => i.id === activeSection) ?? NAV_ITEMS[0];

  const todayFormatted = new Date().toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const initials = (profile?.fullName || 'S')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  const handleNavClick = (id: NavSection) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  const renderNavGroup = (group: NavItem['group'], heading: string) => (
    <div className="space-y-1">
      <p className="px-3 pb-1 text-[11px] font-semibold tracking-wide text-slate-400 dark:text-slate-500">
        {heading}
      </p>
      {NAV_ITEMS.filter((i) => i.group === group).map((item) => {
        const Icon = item.icon;
        const isActive = activeSection === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => handleNavClick(item.id)}
            aria-current={isActive ? 'page' : undefined}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm transition-all duration-150 cursor-pointer ${
              isActive
                ? 'bg-indigo-600/10 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-semibold'
                : 'text-slate-600 dark:text-slate-400 font-medium hover:bg-slate-100/80 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <span className="flex items-center gap-3 whitespace-nowrap">
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  isActive ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400 dark:text-slate-500'
                }`}
              />
              <span>{item.label}</span>
            </span>
            {item.id === 'notifications' && unreadCount > 0 && (
              <span className="font-mono text-xs tabular-nums text-indigo-600 dark:text-indigo-300 font-semibold">
                {unreadCount}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="h-14 sm:h-16 px-5 flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800/80 shrink-0">
        <button
          type="button"
          onClick={() => handleNavClick('dashboard')}
          className="flex items-center gap-2.5 text-left cursor-pointer"
        >
          <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs shadow-indigo-600/25">
            <BookOpen className="w-4 h-4" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            SynaptiCore
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav
        aria-label="Primary navigation"
        className="flex-1 overflow-y-auto px-3 py-5 space-y-6"
      >
        {renderNavGroup('study', 'Study Workspace')}
        <div className="pt-4 border-t border-slate-200/70 dark:border-slate-800/70">
          {renderNavGroup('assess', 'Practice & Analytics')}
        </div>
        <div className="pt-4 border-t border-slate-200/70 dark:border-slate-800/70">
          {renderNavGroup('account', 'Account')}
        </div>
      </nav>

      <div className="p-3.5 border-t border-slate-200/80 dark:border-slate-800/80 space-y-2 shrink-0">
        <button
          type="button"
          onClick={() => handleNavClick('profile')}
          className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl bg-slate-100/70 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors text-left cursor-pointer"
        >
          <div className="w-8 h-8 rounded-full bg-indigo-600/15 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 font-display text-xs font-bold flex items-center justify-center shrink-0">
            {initials || 'S'}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {profile?.fullName || 'Student'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {mode === 'demo' ? 'Interactive Demo Mode' : profile?.email || ''}
            </p>
          </div>
        </button>
        <button
          type="button"
          onClick={logout}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F8FC] dark:bg-[#070B14] text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[260px] shrink-0 bg-white dark:bg-[#0C1220] border-r border-slate-200/80 dark:border-slate-800/80 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-[#0C1220] border-r border-slate-200 dark:border-slate-800 h-full z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 sm:h-16 px-4 sm:px-6 lg:px-8 bg-white/90 dark:bg-[#0C1220]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-4 sticky top-0 z-30 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-medium text-slate-500 dark:text-slate-400 hidden sm:inline whitespace-nowrap">
                Workspace
              </span>
              <span
                className="text-slate-300 dark:text-slate-700 hidden sm:inline"
                aria-hidden="true"
              >
                /
              </span>
              <h1 className="font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-white truncate">
                {activeItem.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <span className="hidden md:inline font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
              {todayFormatted}
            </span>

            <PWAInstallButton />

            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="p-2 rounded-xl border border-slate-200/90 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => handleNavClick('notifications')}
              aria-label={`View notifications (${unreadCount} unread)`}
              className="relative px-2.5 py-2 rounded-xl border border-slate-200/90 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer inline-flex items-center gap-1.5"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="font-mono text-[11px] font-semibold tabular-nums text-indigo-600 dark:text-indigo-400">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleNavClick('quiz')}
              className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs shadow-indigo-600/20"
            >
              New AI Quiz
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1360px] w-full mx-auto">
          {!isOnline && (
            <div
              role="status"
              data-testid="offline-mode-banner"
              className="mb-5 px-4 py-3 rounded-xl border border-amber-300/80 dark:border-amber-800/70 bg-amber-50/90 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-xs sm:text-sm flex items-start sm:items-center gap-2.5"
            >
              <WifiOff className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0 text-amber-700 dark:text-amber-300" />
              <p className="leading-snug">
                <strong className="font-semibold">Offline Mode:</strong> No internet connection detected. Cached study materials and PYQ quizzes remain available.
                {pendingSyncCount > 0 && (
                  <span className="font-mono tabular-nums ml-1.5 text-amber-800 dark:text-amber-300">
                    ({pendingSyncCount} offline update{pendingSyncCount === 1 ? '' : 's'} queued for sync)
                  </span>
                )}
              </p>
            </div>
          )}
          {children}
        </main>
      </div>

      <DoubtChatbotWidget
        activeSection={activeSection}
        onExpandToFullView={() => onNavigate('doubts')}
      />
    </div>
  );
};
