// Pure helpers for the task views (Today / Upcoming / Overdue / ...). Local-time day boundaries, no RN/Firebase imports.
import type {TaskPriority} from '../models/task';

export type TaskView = 'all' | 'today' | 'upcoming' | 'overdue' | 'important' | 'completed' | 'blocked';
export const TASK_VIEWS: {key: TaskView; label: string}[] = [
  {key: 'all', label: 'All'},
  {key: 'today', label: 'Today'},
  {key: 'upcoming', label: 'Upcoming'},
  {key: 'overdue', label: 'Overdue'},
  {key: 'important', label: 'Important'},
  {key: 'blocked', label: 'Blocked'},
  {key: 'completed', label: 'Completed'},
];

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
export const addCalendarDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
export const startOfTomorrow = (now: Date) => addCalendarDays(startOfDay(now), 1);
export const isSameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** [start, end) of the local calendar day containing `d`. */
export const dayRange = (d: Date): [Date, Date] => [startOfDay(d), addCalendarDays(startOfDay(d), 1)];
/** [start, end) of the local calendar month containing `d`. */
export const monthRange = (d: Date): [Date, Date] => [new Date(d.getFullYear(), d.getMonth(), 1), new Date(d.getFullYear(), d.getMonth() + 1, 1)];

export type DueBucket = 'overdue' | 'today' | 'tomorrow' | 'later' | 'none';

/**
 * Where an OPEN task belongs. A task due earlier today at a time that has passed is still "today"-bucketed in lists
 * but counted as overdue by the Overdue view (due < now); the bucket is only used to group the All view.
 */
export function bucketOf(due: Date | null, now: Date): DueBucket {
  if (!due) return 'none';
  const today = startOfDay(now);
  if (due.getTime() < today.getTime()) return 'overdue';
  if (due.getTime() < addCalendarDays(today, 1).getTime()) return 'today';
  if (due.getTime() < addCalendarDays(today, 2).getTime()) return 'tomorrow';
  return 'later';
}

export const BUCKET_TITLES: Record<DueBucket, string> = {overdue: 'Overdue', today: 'Today', tomorrow: 'Tomorrow', later: 'Later', none: 'No due date'};
export const BUCKET_ORDER: DueBucket[] = ['overdue', 'today', 'tomorrow', 'later', 'none'];

export function isOverdue(due: Date | null, completed: boolean, now: Date): boolean {
  return !!due && !completed && due.getTime() < now.getTime();
}

export const isImportant = (p: TaskPriority) => p === 'high' || p === 'urgent';

const fmtTime = (d: Date) => d.toLocaleTimeString(undefined, {hour: 'numeric', minute: '2-digit'});
const fmtDate = (d: Date, now: Date) =>
  d.toLocaleDateString(undefined, {weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? {year: 'numeric'} : {})});

/**
 * A due date WITHOUT a time of day is stored as 23:59 of that day (see `dateOnlyDue`): it is not overdue until the day is over,
 * and it falls in the right Today / Tomorrow range. (A task deliberately set to exactly 23:59 is therefore shown as date-only.)
 */
export const hasDueTime = (due: Date) => !(due.getHours() === 23 && due.getMinutes() === 59);

/** "Today, 5:00 PM", "Tomorrow", "Mon, 16 Nov". Date-only due dates (23:59) show no time. */
export function formatDue(due: Date, now: Date): string {
  const hasTime = hasDueTime(due);
  const t = hasTime ? `, ${fmtTime(due)}` : '';
  const dayDiff = Math.round((startOfDay(due).getTime() - startOfDay(now).getTime()) / 86_400_000);
  if (dayDiff === 0) return `Today${t}`;
  if (dayDiff === 1) return `Tomorrow${t}`;
  if (dayDiff === -1) return `Yesterday${t}`;
  return `${fmtDate(due, now)}${t}`;
}

/** Combine a date (day) and a time (hours/minutes) into one local Date. Without a time the result is 23:59 (date-only due date). */
export const combineDateTime = (day: Date, time: Date | null) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate(), time ? time.getHours() : 23, time ? time.getMinutes() : 59, 0, 0);

export const dateOnlyDue = (day: Date) => combineDateTime(day, null);
