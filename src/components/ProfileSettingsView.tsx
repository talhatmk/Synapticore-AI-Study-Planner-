import React, { useState } from 'react';
import { CheckCircle2, Moon, RotateCcw, Sun, User } from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import type { PreferredStudyTime } from '../types/study';

const DEFAULT_AVATAR_PATH =
  '/src/assets/images/avatar_student_default_1794906132209.jpg';

interface ProfileSettingsViewProps {
  section: 'profile' | 'settings';
}

export const ProfileSettingsView: React.FC<ProfileSettingsViewProps> = ({
  section,
}) => {
  const {
    mode,
    profile,
    theme,
    setTheme,
    updateUserProfile,
    changePassword,
    resetDemoData,
    logout,
  } = useStudy();

  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [dailyHours, setDailyHours] = useState(profile?.dailyStudyHours || 4);
  const [preferredTime, setPreferredTime] = useState<PreferredStudyTime>(
    profile?.preferredStudyTime || 'evening',
  );
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    profile?.notificationsEnabled ?? true,
  );
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [pwStatus, setPwStatus] = useState<string | null>(null);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveMessage(null);
    await updateUserProfile({
      fullName: fullName.trim() || profile?.fullName || 'Student',
      dailyStudyHours: Number(dailyHours),
      preferredStudyTime: preferredTime,
      notificationsEnabled,
    });
    setSaveMessage('Preferences updated.');
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwStatus(null);
    if (newPassword.length < 6) {
      setPwStatus('New password must be at least 6 characters.');
      return;
    }
    const res = await changePassword(newPassword);
    if (res.ok) {
      setPwStatus('Password updated successfully.');
      setNewPassword('');
    } else {
      setPwStatus(res.error || 'Could not update password.');
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Profile Header Card */}
      <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col sm:flex-row sm:items-center gap-5">
        <div className="w-16 h-16 rounded-full overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shrink-0">
          {!avatarFailed ? (
            <img
              src={DEFAULT_AVATAR_PATH}
              alt={profile?.fullName || 'Student portrait'}
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-slate-500">
              <User className="w-7 h-7" />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <h2 className="font-editorial text-xl font-semibold text-slate-900 dark:text-white truncate">
            {profile?.fullName || 'Student'}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 truncate">
            {profile?.email || 'student@university.edu'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {mode === 'demo'
              ? 'Interactive Demo Workspace (local persistence)'
              : 'Synced with Firebase Cloud Firestore'}
          </p>
        </div>
      </section>

      {/* Profile & Study Preferences Form */}
      <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
        <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
          {section === 'profile' ? 'Student Profile & Study Defaults' : 'Application Settings'}
        </h3>

        {saveMessage && (
          <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 text-sm text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{saveMessage}</span>
          </div>
        )}

        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="prof-name"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Full Name
              </label>
              <input
                id="prof-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="prof-email"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Email Address
              </label>
              <input
                id="prof-email"
                type="email"
                value={profile?.email || ''}
                disabled
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="prof-hours"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Default Daily Study Hours
              </label>
              <input
                id="prof-hours"
                type="number"
                min={1}
                max={14}
                step={0.5}
                value={dailyHours}
                onChange={(e) => setDailyHours(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="prof-time"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Preferred Study Window
              </label>
              <select
                id="prof-time"
                value={preferredTime}
                onChange={(e) => setPreferredTime(e.target.value as PreferredStudyTime)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="morning">Morning</option>
                <option value="afternoon">Afternoon</option>
                <option value="evening">Evening</option>
                <option value="night">Night</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <label
              htmlFor="prof-notifs"
              className="text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Enable study &amp; exam reminders
            </label>
            <input
              id="prof-notifs"
              type="checkbox"
              checked={notificationsEnabled}
              onChange={(e) => setNotificationsEnabled(e.target.checked)}
              className="w-4 h-4 accent-indigo-600 cursor-pointer"
            />
          </div>

          <button
            type="submit"
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
          >
            Save Preferences
          </button>
        </form>
      </section>

      {/* Theme Appearance Card */}
      <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Interface Theme
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Choose Light or Dark appearance across all SynaptiCore modules.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer ${
              theme === 'light'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            <span>Light</span>
          </button>
          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer ${
              theme === 'dark'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Moon className="w-3.5 h-3.5" />
            <span>Dark</span>
          </button>
        </div>
      </section>

      {/* Security / Account Actions */}
      <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
        <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
          Account &amp; Security
        </h3>

        {mode === 'firebase' && (
          <form onSubmit={handlePasswordChange} className="flex flex-col sm:flex-row gap-3">
            <input
              type="password"
              aria-label="New password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (min 6 characters)"
              className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              Update Password
            </button>
          </form>
        )}
        {pwStatus && (
          <p className="text-xs text-slate-600 dark:text-slate-400">{pwStatus}</p>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-2">
          {mode === 'demo' && (
            <button
              type="button"
              onClick={resetDemoData}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reset Demo Data</span>
            </button>
          )}
          <button
            type="button"
            onClick={logout}
            className="px-4 py-2 text-sm font-semibold rounded-lg border border-red-300 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </section>
    </div>
  );
};
