// Pure recurrence logic (no React Native / Firebase imports). All arithmetic is in LOCAL time so "every day at 09:00" stays
// at 09:00 across daylight-saving changes.
import type {Recurrence, Task, TaskInput} from '../models/task';

const MAX_LOOP = 4000;

const at = (d: Date, y: number, m: number, day: number) =>
  new Date(y, m, day, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
const daysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();

export const addDays = (d: Date, n: number) => at(d, d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Adds months, clamping the day to the target month (Jan 31 + 1 month = Feb 28/29). */
export function addMonths(d: Date, n: number): Date {
  const total = d.getFullYear() * 12 + d.getMonth() + n;
  const y = Math.floor(total / 12);
  const m = total - y * 12;
  return at(d, y, m, Math.min(d.getDate(), daysInMonth(y, m)));
}
export const addYears = (d: Date, n: number) => addMonths(d, n * 12);

const startOfWeek = (d: Date) => at(d, d.getFullYear(), d.getMonth(), d.getDate() - d.getDay()); // Sunday

/** Next date after `due` that falls on one of `weekdays`, honouring "every N weeks" (weeks counted from due's week). */
function nextWeekday(due: Date, weekdays: number[], interval: number): Date | null {
  const set = new Set(weekdays);
  const base = startOfWeek(due);
  for (let i = 1; i <= 7 * interval * 2 + 7 && i < MAX_LOOP; i++) {
    const cand = addDays(due, i);
    const weekIndex = Math.round((startOfWeek(cand).getTime() - base.getTime()) / (7 * 86_400_000));
    if (set.has(cand.getDay()) && weekIndex % interval === 0) return cand;
  }
  return null;
}

/**
 * The occurrence after `due`, or null when the series is finished (`until` passed) or the rule is invalid.
 * Note: after a month-end clamp (31st -> 28th) the series continues from the clamped day.
 */
export function nextOccurrence(due: Date, rec: Recurrence): Date | null {
  const n = rec.interval;
  if (!Number.isInteger(n) || n < 1 || n > 365) return null;
  let next: Date | null;
  const unit = rec.freq === 'custom' ? rec.unit : ({daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year'} as const)[rec.freq];
  switch (unit) {
    case 'day':
      next = addDays(due, n);
      break;
    case 'week':
      next = rec.byWeekday?.length ? nextWeekday(due, rec.byWeekday, n) : addDays(due, 7 * n);
      break;
    case 'month':
      next = addMonths(due, n);
      break;
    case 'year':
      next = addYears(due, n);
      break;
    default:
      return null;
  }
  if (!next) return null;
  if (rec.until && next.getTime() > rec.until.getTime()) return null;
  return next;
}

/** First occurrence strictly after `after` (skips occurrences already in the past, capped to avoid endless loops). */
export function nextOccurrenceAfter(due: Date, rec: Recurrence, after: Date): Date | null {
  let cur: Date | null = nextOccurrence(due, rec);
  for (let i = 0; cur && cur.getTime() <= after.getTime() && i < MAX_LOOP; i++) cur = nextOccurrence(cur, rec);
  return cur && cur.getTime() > after.getTime() ? cur : null;
}

export interface CompletionPlan {
  /** Task to create for the next occurrence (null for non-recurring tasks or when the series has ended). */
  next: TaskInput | null;
  /** Deterministic id of the next occurrence: completing the same task twice can never create two of them. */
  nextId: string | null;
  nextDue: Date | null;
}

/** Series root of a task id: 'abc' and 'abc-1731000000000' belong to the same series. */
export const seriesRoot = (id: string) => id.split('-')[0];

/**
 * What happens next when a task is completed.
 * - Recurring (with a due date): the next occurrence is built from the task, moved to the first due date after `now`
 *   (or after the old due date, whichever is later), with start date / reminder shifted by the same distance and all
 *   subtasks reset to not-done.
 * - The new task id is derived from the series root and the next due time, so a repeated or concurrent completion
 *   produces the SAME id (the second create is rejected by the rules) - no duplicates.
 */
export function planCompletion(task: Pick<Task, 'id' | 'title' | 'description' | 'priority' | 'startDate' | 'dueDate' | 'reminderAt' | 'recurrence' | 'folderId' | 'categoryId' | 'subtasks'>, now: Date): CompletionPlan {
  if (!task.recurrence || !task.dueDate) return {next: null, nextId: null, nextDue: null};
  const after = new Date(Math.max(now.getTime(), task.dueDate.getTime()));
  const nextDue = nextOccurrenceAfter(task.dueDate, task.recurrence, after);
  if (!nextDue) return {next: null, nextId: null, nextDue: null};
  const shift = nextDue.getTime() - task.dueDate.getTime();
  const moved = (d: Date | null) => (d ? new Date(d.getTime() + shift) : null);
  return {
    nextDue,
    nextId: `${seriesRoot(task.id)}-${nextDue.getTime()}`,
    next: {
      title: task.title,
      description: task.description,
      priority: task.priority,
      status: 'pending',
      startDate: moved(task.startDate),
      dueDate: nextDue,
      reminderAt: moved(task.reminderAt),
      recurrence: task.recurrence,
      folderId: task.folderId,
      categoryId: task.categoryId,
      subtasks: task.subtasks.map(s => ({...s, done: false})),
    },
  };
}

export function describeRecurrence(r: Recurrence | null): string {
  if (!r) return 'Does not repeat';
  const every = (unit: string) => (r.interval === 1 ? `Every ${unit}` : `Every ${r.interval} ${unit}s`);
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const on = r.byWeekday?.length ? ` on ${[...r.byWeekday].sort().map(d => days[d]).join(', ')}` : '';
  const unit = r.freq === 'custom' ? r.unit : ({daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year'} as const)[r.freq];
  return `${every(unit ?? 'day')}${unit === 'week' ? on : ''}`;
}
