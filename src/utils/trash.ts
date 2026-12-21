// Pure trash / retention logic (no React Native / Firebase imports).
export type TrashKind = 'note' | 'task' | 'checklist' | 'folder' | 'category' | 'habit' | 'goal' | 'project' | 'event';

export const RETENTION_OPTIONS = [7, 14, 30, 60, 90] as const;
export const DEFAULT_RETENTION_DAYS = 30;
export const MIN_RETENTION_DAYS = 1;
export const MAX_RETENTION_DAYS = 365;
const DAY_MS = 86_400_000;

export const clampRetention = (days: number): number =>
  Number.isFinite(days) ? Math.min(MAX_RETENTION_DAYS, Math.max(MIN_RETENTION_DAYS, Math.round(days))) : DEFAULT_RETENTION_DAYS;

/** Items deleted BEFORE this moment are expired and may be purged automatically. */
export const retentionCutoff = (now: Date, days: number): Date => new Date(now.getTime() - clampRetention(days) * DAY_MS);

/** Whole days left before an item is purged (0 = purged at the next cleanup; negative values are clamped to 0). */
export function daysLeft(deletedAt: Date, now: Date, retentionDays: number): number {
  const msLeft = deletedAt.getTime() + clampRetention(retentionDays) * DAY_MS - now.getTime();
  return Math.max(0, Math.ceil(msLeft / DAY_MS));
}

export const isExpired = (deletedAt: Date, now: Date, retentionDays: number): boolean => deletedAt.getTime() < retentionCutoff(now, retentionDays).getTime();

export function daysLeftLabel(deletedAt: Date, now: Date, retentionDays: number): string {
  const d = daysLeft(deletedAt, now, retentionDays);
  if (d === 0) return 'Deleted soon';
  return d === 1 ? '1 day left' : `${d} days left`;
}

export interface TrashEntry {
  kind: TrashKind;
  id: string;
  title: string;
  deletedAt: Date;
  version: number;
}

/** Newest deletion first; an entry without a deletion time (should not happen) sorts last. */
export const sortTrash = (entries: TrashEntry[]): TrashEntry[] =>
  [...entries].sort((a, b) => (b.deletedAt?.getTime() ?? 0) - (a.deletedAt?.getTime() ?? 0) || a.title.localeCompare(b.title));

export const KIND_LABEL: Record<TrashKind, string> = {
  note: 'Note',
  task: 'Task',
  checklist: 'Checklist',
  folder: 'Folder',
  category: 'Category',
  habit: 'Habit',
  goal: 'Goal',
  project: 'Project',
  event: 'Event',
};

export function countByKind(entries: TrashEntry[]): Record<TrashKind, number> {
  const out: Record<TrashKind, number> = {note: 0, task: 0, checklist: 0, folder: 0, category: 0, habit: 0, goal: 0, project: 0, event: 0};
  entries.forEach(e => (out[e.kind] += 1));
  return out;
}
