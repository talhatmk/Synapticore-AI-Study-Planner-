export type PomodoroPhase = 'focus' | 'shortBreak' | 'longBreak';

export interface PomodoroSettings {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  sessionsUntilLongBreak: number;
  autoStartBreaks: boolean;
  autoStartFocus: boolean;
  soundEnabled: boolean;
}

export const DEFAULT_POMODORO_SETTINGS: PomodoroSettings = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  sessionsUntilLongBreak: 4,
  autoStartBreaks: false,
  autoStartFocus: false,
  soundEnabled: true,
};

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function clampPomodoroSettings(
  partial: Partial<PomodoroSettings>,
): PomodoroSettings {
  return {
    focusMinutes: clampInt(
      partial.focusMinutes,
      DEFAULT_POMODORO_SETTINGS.focusMinutes,
      1,
      120,
    ),
    shortBreakMinutes: clampInt(
      partial.shortBreakMinutes,
      DEFAULT_POMODORO_SETTINGS.shortBreakMinutes,
      1,
      60,
    ),
    longBreakMinutes: clampInt(
      partial.longBreakMinutes,
      DEFAULT_POMODORO_SETTINGS.longBreakMinutes,
      1,
      90,
    ),
    sessionsUntilLongBreak: clampInt(
      partial.sessionsUntilLongBreak,
      DEFAULT_POMODORO_SETTINGS.sessionsUntilLongBreak,
      2,
      8,
    ),
    autoStartBreaks: Boolean(
      partial.autoStartBreaks ?? DEFAULT_POMODORO_SETTINGS.autoStartBreaks,
    ),
    autoStartFocus: Boolean(
      partial.autoStartFocus ?? DEFAULT_POMODORO_SETTINGS.autoStartFocus,
    ),
    soundEnabled: Boolean(
      partial.soundEnabled ?? DEFAULT_POMODORO_SETTINGS.soundEnabled,
    ),
  };
}

export function getPhaseDurationSeconds(
  phase: PomodoroPhase,
  settings: PomodoroSettings,
): number {
  switch (phase) {
    case 'focus':
      return settings.focusMinutes * 60;
    case 'shortBreak':
      return settings.shortBreakMinutes * 60;
    case 'longBreak':
      return settings.longBreakMinutes * 60;
  }
}

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function computeProgressRatio(secondsLeft: number, totalSeconds: number): number {
  if (totalSeconds <= 0) return 0;
  const elapsed = totalSeconds - secondsLeft;
  return Math.min(1, Math.max(0, elapsed / totalSeconds));
}

export function getNextPhaseAfterCompletion(
  currentPhase: PomodoroPhase,
  completedFocusSessions: number,
  settings: PomodoroSettings,
): { nextPhase: PomodoroPhase; nextCompletedFocusCount: number } {
  if (currentPhase === 'focus') {
    const nextCompletedFocusCount = completedFocusSessions + 1;
    const isLongBreakDue =
      nextCompletedFocusCount % Math.max(2, settings.sessionsUntilLongBreak) === 0;
    return {
      nextPhase: isLongBreakDue ? 'longBreak' : 'shortBreak',
      nextCompletedFocusCount,
    };
  }
  return {
    nextPhase: 'focus',
    nextCompletedFocusCount: completedFocusSessions,
  };
}

export function getPhaseLabel(phase: PomodoroPhase): string {
  switch (phase) {
    case 'focus':
      return 'Focus Session';
    case 'shortBreak':
      return 'Short Break';
    case 'longBreak':
      return 'Long Break';
  }
}
