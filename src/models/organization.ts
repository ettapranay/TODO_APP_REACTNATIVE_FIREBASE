import type {BaseEntity} from './common';

export interface Folder extends BaseEntity {
  name: string;
  color: string;
}
export type FolderInput = Partial<Pick<Folder, 'name' | 'color'>>;

export interface Category extends BaseEntity {
  name: string;
  color: string;
}
export type CategoryInput = Partial<Pick<Category, 'name' | 'color'>>;

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
  order: number;
}

export interface Checklist extends BaseEntity {
  title: string;
  description: string;
  items: ChecklistItem[]; // max 500
  moveCompleted: boolean; // push completed items to the bottom
  noteId: string | null; // when the checklist is the body of a note
  folderId: string | null;
}
export type ChecklistInput = Partial<Pick<Checklist, 'title' | 'description' | 'items' | 'moveCompleted' | 'noteId' | 'folderId'>>;

export type ReminderTarget = 'task' | 'note';
export interface Reminder extends BaseEntity {
  targetType: ReminderTarget;
  targetId: string;
  remindAt: Date;
  snoozedUntil: Date | null;
  isActive: boolean;
  repeatFreq: 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';
}
export type ReminderInput = Partial<Pick<Reminder, 'targetType' | 'targetId' | 'remindAt' | 'snoozedUntil' | 'isActive' | 'repeatFreq'>>;

/** users/{uid}/settings/preferences - synced user preferences. */
export interface Preferences {
  defaultNoteColor: string;
  defaultSort: 'updatedAt' | 'createdAt' | 'title';
  defaultTaskPriority: 'low' | 'medium' | 'high' | 'urgent';
  trashRetentionDays: number; // 1..365
  moveCompletedChecklistItems: boolean;
  remindersEnabled: boolean;
  defaultSnoozeMinutes: number; // 1..1440
}

export const DEFAULT_PREFERENCES: Preferences = {
  defaultNoteColor: 'default',
  defaultSort: 'updatedAt',
  defaultTaskPriority: 'medium',
  trashRetentionDays: 30,
  moveCompletedChecklistItems: false,
  remindersEnabled: true,
  defaultSnoozeMinutes: 10,
};
