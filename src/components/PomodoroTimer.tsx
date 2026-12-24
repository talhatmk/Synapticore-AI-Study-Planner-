import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { StudyTask } from '../types/study';
import {
  clampPomodoroSettings,
  computeProgressRatio,
  DEFAULT_POMODORO_SETTINGS,
  formatCountdown,
  getNextPhaseAfterCompletion,
  getPhaseDurationSeconds,
  getPhaseLabel,
  type PomodoroPhase,
  type PomodoroSettings,
} from '../utils/pomodoro';

const SETTINGS_STORAGE_KEY = 'synapticore_pomodoro_settings_v1';

interface PomodoroTimerProps {
  tasks: StudyTask[];
  onToggleTaskStatus: (task: StudyTask) => Promise<void>;
}

function loadStoredSettings(): PomodoroSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_POMODORO_SETTINGS;
    return clampPomodoroSettings(JSON.parse(raw) as Partial<PomodoroSettings>);
  } catch {
    return DEFAULT_POMODORO_SETTINGS;
  }
}

function playGentleChime() {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);
      gain.gain.setValueAtTime(0.001, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.16 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.38);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1000);
  } catch {
    // Ignore audio restrictions in headless or muted browsers
  }
}

export const PomodoroTimer: React.FC<PomodoroTimerProps> = ({
  tasks,
  onToggleTaskStatus,
}) => {
  const [settings, setSettings] = useState<PomodoroSettings>(loadStoredSettings);
  const [phase, setPhase] = useState<PomodoroPhase>('focus');
  const [secondsLeft, setSecondsLeft] = useState<number>(() =>
    getPhaseDurationSeconds('focus', loadStoredSettings()),
  );
  const [isRunning, setIsRunning] = useState(false);
  const [completedFocusCount, setCompletedFocusCount] = useState(0);
  const [focusedMinutesTotal, setFocusedMinutesTotal] = useState(0);
  const [selectedTaskId, setSelectedTaskId] = useState<string>('');
  const [showPreferences, setShowPreferences] = useState(false);
  const [phaseAnnouncement, setPhaseAnnouncement] = useState<string | null>(null);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const pendingTasks = useMemo(
    () => tasks.filter((t) => t.status === 'pending'),
    [tasks],
  );

  const activeTask = useMemo(
    () => pendingTasks.find((t) => t.id === selectedTaskId) || null,
    [pendingTasks, selectedTaskId],
  );

  useEffect(() => {
    if (selectedTaskId && !pendingTasks.some((t) => t.id === selectedTaskId)) {
      setSelectedTaskId('');
    }
  }, [pendingTasks, selectedTaskId]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  const advanceToNextPhase = useCallback(
    (completedNaturally: boolean) => {
      const currentSettings = settingsRef.current;
      if (completedNaturally) {
        if (currentSettings.soundEnabled) {
          playGentleChime();
        }
        if (phase === 'focus') {
          setFocusedMinutesTotal((m) => m + currentSettings.focusMinutes);
        }
      }

      const { nextPhase, nextCompletedFocusCount } = getNextPhaseAfterCompletion(
        phase,
        completedFocusCount,
        currentSettings,
      );

      setCompletedFocusCount(nextCompletedFocusCount);
      setPhase(nextPhase);
      setSecondsLeft(getPhaseDurationSeconds(nextPhase, currentSettings));

      const shouldAutoStart =
        completedNaturally &&
        ((nextPhase === 'focus' && currentSettings.autoStartFocus) ||
          (nextPhase !== 'focus' && currentSettings.autoStartBreaks));

      setIsRunning(shouldAutoStart);
      if (completedNaturally) {
        setPhaseAnnouncement(
          `${getPhaseLabel(phase)} complete. Switched to ${getPhaseLabel(nextPhase)}.`,
        );
      } else {
        setPhaseAnnouncement(null);
      }
    },
    [completedFocusCount, phase],
  );

  useEffect(() => {
    if (!isRunning) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          window.setTimeout(() => advanceToNextPhase(true), 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRunning, advanceToNextPhase]);

  const handleSelectPhase = (nextPhase: PomodoroPhase) => {
    setIsRunning(false);
    setPhase(nextPhase);
    setSecondsLeft(getPhaseDurationSeconds(nextPhase, settings));
    setPhaseAnnouncement(null);
  };

  const handleReset = () => {
    setIsRunning(false);
    setSecondsLeft(getPhaseDurationSeconds(phase, settings));
    setPhaseAnnouncement(null);
  };

  const handleUpdateDuration = (
    field: 'focusMinutes' | 'shortBreakMinutes' | 'longBreakMinutes',
    rawValue: number,
  ) => {
    const next = clampPomodoroSettings({ ...settings, [field]: rawValue });
    setSettings(next);
    if (!isRunning) {
      if (
        (field === 'focusMinutes' && phase === 'focus') ||
        (field === 'shortBreakMinutes' && phase === 'shortBreak') ||
        (field === 'longBreakMinutes' && phase === 'longBreak')
      ) {
        setSecondsLeft(getPhaseDurationSeconds(phase, next));
      }
    }
  };

  const handleApplyPreset = (focus: number, shortBreak: number, longBreak: number) => {
    const next = clampPomodoroSettings({
      ...settings,
      focusMinutes: focus,
      shortBreakMinutes: shortBreak,
      longBreakMinutes: longBreak,
    });
    setSettings(next);
    setIsRunning(false);
    setSecondsLeft(getPhaseDurationSeconds(phase, next));
    setPhaseAnnouncement(null);
  };

  const totalPhaseSeconds = getPhaseDurationSeconds(phase, settings);
  const progress = computeProgressRatio(secondsLeft, totalPhaseSeconds);
  const radius = 74;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference * (1 - progress);
  const isBreakPhase = phase !== 'focus';

  return (
    <aside
      aria-label="Pomodoro study timer"
      className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-5"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-editorial text-lg font-semibold text-slate-900 dark:text-white">
            Pomodoro Focus Timer
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
            {completedFocusCount} session{completedFocusCount === 1 ? '' : 's'} done ·{' '}
            {focusedMinutesTotal} min focused
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              setSettings((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
            }
            aria-label={
              settings.soundEnabled
                ? 'Mute timer completion chime'
                : 'Enable timer completion chime'
            }
            title={settings.soundEnabled ? 'Chime enabled' : 'Chime muted'}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
          >
            {settings.soundEnabled ? (
              <Volume2 className="w-4 h-4" />
            ) : (
              <VolumeX className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setShowPreferences((v) => !v)}
            aria-expanded={showPreferences}
            aria-label="Toggle Pomodoro auto-start preferences"
            title="Auto-start & cycle preferences"
            className={`p-2 rounded-lg border transition-colors cursor-pointer ${
              showPreferences
                ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Phase Segmented Control */}
      <div
        role="tablist"
        aria-label="Pomodoro interval phase"
        className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80"
      >
        {(
          [
            { id: 'focus', label: 'Focus' },
            { id: 'shortBreak', label: 'Short Break' },
            { id: 'longBreak', label: 'Long Break' },
          ] as const
        ).map((tab) => {
          const active = phase === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleSelectPhase(tab.id)}
              className={`px-2 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap truncate ${
                active
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Ring Display */}
      <div className="flex flex-col items-center justify-center py-1">
        <div className="relative w-44 h-44 flex items-center justify-center">
          <svg
            viewBox="0 0 180 180"
            className="w-full h-full -rotate-90"
            aria-hidden="true"
          >
            <circle
              cx="90"
              cy="90"
              r={radius}
              fill="none"
              strokeWidth="7"
              className="stroke-slate-200/80 dark:stroke-slate-800"
            />
            <circle
              cx="90"
              cy="90"
              r={radius}
              fill="none"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeOffset}
              className={`transition-[stroke-dashoffset] duration-300 ${
                isBreakPhase
                  ? 'stroke-emerald-600 dark:stroke-emerald-400'
                  : 'stroke-indigo-600 dark:stroke-indigo-400'
              }`}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4">
            <span className="text-[11px] font-semibold tracking-wide text-slate-500 dark:text-slate-400">
              {getPhaseLabel(phase)}
            </span>
            <span
              data-testid="pomodoro-countdown"
              className="font-mono text-4xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-white mt-0.5"
            >
              {formatCountdown(secondsLeft)}
            </span>
            <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 mt-0.5">
              {Math.round(totalPhaseSeconds / 60)} min interval
            </span>
          </div>
        </div>
      </div>

      {phaseAnnouncement && (
        <p
          role="status"
          aria-live="polite"
          className="text-xs text-center text-indigo-700 dark:text-indigo-300 font-medium"
        >
          {phaseAnnouncement}
        </p>
      )}

      {/* Primary Transport Controls */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setPhaseAnnouncement(null);
            setIsRunning((r) => !r);
          }}
          className={`flex-1 h-10 px-4 rounded-xl text-sm font-semibold text-white transition-colors inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap ${
            isBreakPhase
              ? 'bg-emerald-600 hover:bg-emerald-700'
              : 'bg-indigo-600 hover:bg-indigo-700'
          }`}
        >
          {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          <span>{isRunning ? 'Pause' : 'Start'}</span>
        </button>

        <button
          type="button"
          onClick={handleReset}
          aria-label="Reset Pomodoro timer"
          title="Reset current interval"
          className="h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors inline-flex items-center justify-center cursor-pointer shrink-0"
        >
          <RotateCcw className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => advanceToNextPhase(false)}
          aria-label="Skip to next interval"
          title="Skip to next phase"
          className="h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors inline-flex items-center justify-center cursor-pointer shrink-0"
        >
          <SkipForward className="w-4 h-4" />
        </button>
      </div>

      {/* Linked Study Task Selector */}
      <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
        <label
          htmlFor="pomodoro-task-select"
          className="block text-xs font-medium text-slate-600 dark:text-slate-400"
        >
          Active Study Task
        </label>
        <select
          id="pomodoro-task-select"
          value={selectedTaskId}
          onChange={(e) => setSelectedTaskId(e.target.value)}
          className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
        >
          <option value="">Open Focus Session (No task linked)</option>
          {pendingTasks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title} ({t.durationMinutes}m)
            </option>
          ))}
        </select>

        {activeTask && (
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {activeTask.subjectName || 'General'} · {activeTask.scheduledDate}
            </span>
            <button
              type="button"
              onClick={() => void onToggleTaskStatus(activeTask)}
              className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Mark Complete</span>
            </button>
          </div>
        )}
      </div>

      {/* Customizable Work & Break Intervals */}
      <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Custom Intervals (min)
          </span>
          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => handleApplyPreset(25, 5, 15)}
              className="font-mono tabular-nums text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              25/5
            </button>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
              ·
            </span>
            <button
              type="button"
              onClick={() => handleApplyPreset(50, 10, 20)}
              className="font-mono tabular-nums text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              50/10
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div>
            <label
              htmlFor="pomo-focus-mins"
              className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              Work
            </label>
            <input
              id="pomo-focus-mins"
              type="number"
              min={1}
              max={120}
              value={settings.focusMinutes}
              onChange={(e) =>
                handleUpdateDuration('focusMinutes', Number(e.target.value))
              }
              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="pomo-short-mins"
              className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              Short Break
            </label>
            <input
              id="pomo-short-mins"
              type="number"
              min={1}
              max={60}
              value={settings.shortBreakMinutes}
              onChange={(e) =>
                handleUpdateDuration('shortBreakMinutes', Number(e.target.value))
              }
              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="pomo-long-mins"
              className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              Long Break
            </label>
            <input
              id="pomo-long-mins"
              type="number"
              min={1}
              max={90}
              value={settings.longBreakMinutes}
              onChange={(e) =>
                handleUpdateDuration('longBreakMinutes', Number(e.target.value))
              }
              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        {showPreferences && (
          <div className="pt-2 space-y-2 text-xs text-slate-600 dark:text-slate-400">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span>Auto-start break intervals</span>
              <input
                type="checkbox"
                checked={settings.autoStartBreaks}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    autoStartBreaks: e.target.checked,
                  }))
                }
                className="rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span>Auto-start next work session</span>
              <input
                type="checkbox"
                checked={settings.autoStartFocus}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    autoStartFocus: e.target.checked,
                  }))
                }
                className="rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500"
              />
            </label>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="pomo-long-every">Long break every (sessions)</label>
              <input
                id="pomo-long-every"
                type="number"
                min={2}
                max={8}
                value={settings.sessionsUntilLongBreak}
                onChange={(e) =>
                  setSettings((prev) =>
                    clampPomodoroSettings({
                      ...prev,
                      sessionsUntilLongBreak: Number(e.target.value),
                    }),
                  )
                }
                className="w-14 px-2 py-1 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-right"
              />
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
