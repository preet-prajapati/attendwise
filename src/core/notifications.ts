/**
 * Reminder notifications (spec §Phase 5): browser notifications for
 * unmarked sessions today. Gated by BOTH the per-profile config toggle and
 * the browser Notification permission — nothing is ever sent without both.
 * Deduplicated to one nudge per profile per day via localStorage.
 */
import type { ProfileData } from './db';
import { toCalendarConfig } from './db';
import type { Weekday } from './types';
import { todayISO, expandDaySchedules } from './calendar';

export function notificationsSupported(): boolean {
  return typeof Notification !== 'undefined';
}

export function permissionState(): NotificationPermission | 'unsupported' {
  if (!notificationsSupported()) return 'unsupported';
  return Notification.permission;
}

/** Ask the user for notification permission. Safe to call repeatedly. */
export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!notificationsSupported()) return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/** Today's non-cancelled sessions that have no final record yet. */
export function unmarkedToday(data: ProfileData): number {
  if (!data.config.workingDays.length) return 0;
  const cfg = toCalendarConfig(data);
  const today = todayISO();
  // JS getDay(): Sun=0..Sat=6 → ISO weekday: Mon=1..Sun=7
  const isoDow = ((new Date(today + 'T00:00:00').getDay() + 6) % 7 + 1) as Weekday;
  if (!cfg.workingDays.includes(isoDow)) return 0;
  const day = expandDaySchedules(cfg, data.records, today, today)[0];
  if (!day) return 0;
  return day.sessions.filter((s) => !s.cancelled && (!s.record || s.record.status === 'unmarked')).length;
}

const notifiedKey = (profileId: string, date: string) => `attendwise.notified.${profileId}.${date}`;

/**
 * Show at most one reminder per profile per day when sessions await marking.
 * Returns the number notified (0 = nothing shown).
 */
export function maybeNotifyToday(data: ProfileData | null): number {
  if (!data) return 0;
  if (!data.config.notificationsEnabled) return 0;
  if (permissionState() !== 'granted') return 0;
  const today = todayISO();
  const key = notifiedKey(data.profile.id, today);
  if (localStorage.getItem(key)) return 0;
  const count = unmarkedToday(data);
  if (count === 0) return 0;
  try {
    new Notification('AttendWise — mark today\u2019s attendance', {
      body: `${count} session${count === 1 ? '' : 's'} today still unmarked. Tap to open AttendWise.`,
      tag: 'attendwise-daily',
    });
    localStorage.setItem(key, '1');
    return count;
  } catch {
    return 0; // notification construction failed (e.g. unsupported context)
  }
}

/** Fire an immediate test notification (used by the Settings screen). */
export function sendTestNotification(): boolean {
  if (!notificationsSupported() || Notification.permission !== 'granted') return false;
  try {
    new Notification('AttendWise — notifications work ✅', {
      body: 'You\u2019ll get one daily reminder when sessions are unmarked.',
      tag: 'attendwise-test',
    });
    return true;
  } catch {
    return false;
  }
}
