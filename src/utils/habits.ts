// Pure habit logic: due-date rules, entry toggling/trimming, streaks (no React Native / Firebase imports).
import type {Habit, HabitEntry} from '../models/habit';

export const MAX_HABIT_ENTRIES = 400;

const pad = (n: number) => String(n).padStart(2, '0');
/** Local day key 'YYYY-MM-DD' (not UTC, so "today" matches what the user sees on screen). */
export const dateKey = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayKey = (now: Date = new Date()): string => dateKey(now);

function dayFromKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Whether a habit is due on the given day, per its frequency. */
export function isDueOn(habit: Pick<Habit, 'frequency' | 'byWeekday' | 'byMonthday'>, date: Date): boolean {
  if (habit.frequency === 'daily') return true;
  if (habit.frequency === 'weekly') return habit.byWeekday.length === 0 || habit.byWeekday.includes(date.getDay());
  // monthly
  return habit.byMonthday.length === 0 || habit.byMonthday.includes(date.getDate());
}

/** Flips (or inserts) the entry for `key`, keeping entries sorted ascending and capped at MAX_HABIT_ENTRIES (oldest dropped). */
export function toggleEntry(entries: HabitEntry[], key: string): HabitEntry[] {
  const existing = entries.find(e => e.date === key);
  let next: HabitEntry[];
  if (existing) {
    next = entries.map(e => (e.date === key ? {...e, done: !e.done} : e));
  } else {
    next = [...entries, {date: key, done: true}];
  }
  next.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return next.length > MAX_HABIT_ENTRIES ? next.slice(next.length - MAX_HABIT_ENTRIES) : next;
}

const doneSet = (entries: HabitEntry[]): Set<string> => new Set(entries.filter(e => e.done).map(e => e.date));

/** Consecutive days (walking backwards from `today`) that were done on every day they were due. Not-due days are skipped. */
export function currentStreak(habit: Pick<Habit, 'frequency' | 'byWeekday' | 'byMonthday' | 'entries'>, today: Date = new Date()): number {
  const done = doneSet(habit.entries);
  let streak = 0;
  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  // A not-yet-answered today does not break the streak; it simply is not counted yet.
  if (isDueOn(habit, cursor) && !done.has(dateKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  for (;;) {
    if (isDueOn(habit, cursor)) {
      if (!done.has(dateKey(cursor))) break;
      streak += 1;
    }
    cursor.setDate(cursor.getDate() - 1);
    // Bound the walk to the recorded history so an old habit with few entries terminates.
    if (habit.entries.length && dateKey(cursor) < habit.entries[0].date) break;
    if (!habit.entries.length) break;
  }
  return streak;
}

/** Longest run, anywhere in the recorded history, of due-days that were all done. */
export function bestStreak(habit: Pick<Habit, 'frequency' | 'byWeekday' | 'byMonthday' | 'entries'>): number {
  if (!habit.entries.length) return 0;
  const done = doneSet(habit.entries);
  const start = dayFromKey(habit.entries[0].date);
  const end = dayFromKey(habit.entries[habit.entries.length - 1].date);
  let best = 0;
  let run = 0;
  for (const cursor = new Date(start); cursor <= end; cursor.setDate(cursor.getDate() + 1)) {
    if (!isDueOn(habit, cursor)) continue;
    if (done.has(dateKey(cursor))) {
      run += 1;
      best = Math.max(best, run);
    } else {
      run = 0;
    }
  }
  return best;
}

/** Number of due days, between `since` and `today` inclusive, that have no `done` entry. */
export function missedCount(habit: Pick<Habit, 'frequency' | 'byWeekday' | 'byMonthday' | 'entries'>, since: Date, today: Date = new Date()): number {
  const done = doneSet(habit.entries);
  let missed = 0;
  const start = new Date(since.getFullYear(), since.getMonth(), since.getDate());
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  for (const cursor = new Date(start); cursor <= end; cursor.setDate(cursor.getDate() + 1)) {
    if (isDueOn(habit, cursor) && !done.has(dateKey(cursor))) missed += 1;
  }
  return missed;
}
