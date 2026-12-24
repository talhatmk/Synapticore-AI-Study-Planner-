import React, { useMemo, useState } from 'react';
import { Bell, CheckCheck, Clock, GraduationCap } from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { calculateDaysRemaining, formatIsoDate } from '../utils/planner';

export const NotificationsView: React.FC = () => {
  const {
    exams,
    tasks,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
  } = useStudy();

  const todayIso = useMemo(() => formatIsoDate(new Date()), []);
  const [browserPermission, setBrowserPermission] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  );

  const liveDeadlineAlerts = useMemo(() => {
    const alerts: Array<{ id: string; title: string; detail: string; kind: 'exam' | 'task' }> = [];
    for (const ex of exams) {
      if (ex.status !== 'upcoming') continue;
      const days = calculateDaysRemaining(ex.examDate, todayIso);
      if (days >= 0 && days <= 14) {
        alerts.push({
          id: `live-ex-${ex.id}`,
          kind: 'exam',
          title: `${ex.title} in ${days} day${days === 1 ? '' : 's'}`,
          detail: `Scheduled on ${ex.examDate}. Review pending syllabus topics and recent quiz mistakes.`,
        });
      }
    }
    const pendingToday = tasks.filter(
      (t) => t.scheduledDate === todayIso && t.status === 'pending',
    );
    if (pendingToday.length > 0) {
      alerts.push({
        id: 'live-today-tasks',
        kind: 'task',
        title: `${pendingToday.length} study task${pendingToday.length === 1 ? '' : 's'} due today`,
        detail: pendingToday.map((t) => `${t.title} (${t.durationMinutes}m)`).join(' · '),
      });
    }
    return alerts;
  }, [exams, tasks, todayIso]);

  const requestBrowserNotifications = async () => {
    if (typeof Notification === 'undefined') {
      setBrowserPermission('unsupported');
      return;
    }
    const perm = await Notification.requestPermission();
    setBrowserPermission(perm);
    if (perm === 'granted') {
      new Notification('SynaptiCore Reminders Enabled', {
        body: 'In-session study and examination reminders are active while SynaptiCore is open.',
      });
    }
  };

  return (
    <div className="space-y-6">
      <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-editorial text-xl font-semibold text-slate-900 dark:text-white">
            Notifications &amp; Study Reminders
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Upcoming examination countdowns, today&apos;s pending tasks, and study alerts while your session is active.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {browserPermission !== 'granted' && browserPermission !== 'unsupported' && (
            <button
              type="button"
              onClick={requestBrowserNotifications}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              Enable In-Browser Alerts
            </button>
          )}
          <button
            type="button"
            onClick={markAllNotificationsRead}
            className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <CheckCheck className="w-4 h-4" />
            <span>Mark All Read</span>
          </button>
        </div>
      </section>

      {/* Active Schedule & Exam Alerts */}
      {liveDeadlineAlerts.length > 0 && (
        <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Active Deadlines &amp; Today&apos;s Pending Blocks
          </h3>
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {liveDeadlineAlerts.map((al) => (
              <li key={al.id} className="py-3 flex items-start gap-3">
                {al.kind === 'exam' ? (
                  <GraduationCap className="w-4 h-4 text-indigo-600 dark:text-indigo-400 mt-0.5 shrink-0" />
                ) : (
                  <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                )}
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    {al.title}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    {al.detail}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Persisted Notification Feed */}
      <section className="editorial-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
          Notification History
        </h3>

        {notifications.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <Bell className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No notifications yet.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {notifications.map((n) => (
              <li
                key={n.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="capitalize">{n.type}</span>
                    <span aria-hidden="true">·</span>
                    <span>{n.isRead ? 'Read' : 'Unread'}</span>
                  </div>
                  <p
                    className={`text-sm font-semibold ${
                      n.isRead
                        ? 'text-slate-600 dark:text-slate-400'
                        : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {n.title}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {n.message}
                  </p>
                </div>

                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => markNotificationRead(n.id)}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0 self-start sm:self-auto"
                  >
                    Mark as Read
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
