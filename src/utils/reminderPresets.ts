// Reminder presets for the task form. A preset is stored as an absolute `reminderAt` timestamp; the form recomputes it from the
// due date, so changing the due date keeps "1 hour before" meaning 1 hour before. (Scheduling the notification is M11.)

export type ReminderMode = 'none' | 'atDue' | '10m' | '1h' | '1d' | 'morning' | 'custom';

export const REMINDER_MODES: {key: ReminderMode; label: string}[] = [
  {key: 'none', label: 'No reminder'},
  {key: 'atDue', label: 'At due time'},
  {key: '10m', label: '10 minutes before'},
  {key: '1h', label: '1 hour before'},
  {key: '1d', label: '1 day before'},
  {key: 'morning', label: 'Morning of due date (9:00)'},
  {key: 'custom', label: 'Pick date and time…'},
];

const OFFSET_MS: Partial<Record<ReminderMode, number>> = {atDue: 0, '10m': 10 * 60_000, '1h': 3_600_000, '1d': 86_400_000};
const morningOf = (due: Date) => new Date(due.getFullYear(), due.getMonth(), due.getDate(), 9, 0, 0, 0);

/** The reminder time for a mode, or null when it cannot be computed (no due date for a relative preset). */
export function computeReminder(mode: ReminderMode, due: Date | null, custom: Date | null): Date | null {
  if (mode === 'none') return null;
  if (mode === 'custom') return custom;
  if (!due) return null;
  if (mode === 'morning') return morningOf(due);
  return new Date(due.getTime() - (OFFSET_MS[mode] ?? 0));
}

/** Which preset (if any) an existing reminder corresponds to; anything else is 'custom'. */
export function inferReminderMode(reminderAt: Date | null, due: Date | null): ReminderMode {
  if (!reminderAt) return 'none';
  if (due) {
    for (const m of ['atDue', '10m', '1h', '1d'] as ReminderMode[]) {
      if (computeReminder(m, due, null)!.getTime() === reminderAt.getTime()) return m;
    }
    if (morningOf(due).getTime() === reminderAt.getTime()) return 'morning';
  }
  return 'custom';
}
