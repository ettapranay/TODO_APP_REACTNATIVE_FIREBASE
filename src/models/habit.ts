import type {BaseEntity} from './common';

export type HabitFrequency = 'daily' | 'weekly' | 'monthly';

export interface HabitEntry {
  date: string; // 'YYYY-MM-DD' local day key
  done: boolean;
}

export interface Habit extends BaseEntity {
  title: string;
  description: string;
  frequency: HabitFrequency;
  byWeekday: number[]; // weekly: 0=Sun..6=Sat, which days it is due
  byMonthday: number[]; // monthly: 1..31
  color: string;
  folderId: string | null;
  isArchived: boolean;
  entries: HabitEntry[]; // max 400, most recent kept
}

export type HabitInput = Partial<
  Pick<Habit, 'title' | 'description' | 'frequency' | 'byWeekday' | 'byMonthday' | 'color' | 'folderId' | 'isArchived' | 'entries'>
>;
