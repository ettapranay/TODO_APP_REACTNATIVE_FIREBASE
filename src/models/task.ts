import type {BaseEntity} from './common';

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';
export type RecurrenceFreq = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';

export interface Recurrence {
  freq: RecurrenceFreq;
  interval: number; // every N units (1..365)
  unit?: 'day' | 'week' | 'month' | 'year'; // required for 'custom'
  byWeekday?: number[]; // 0=Sun..6=Sat, for weekly/custom-week
  until?: Date | null;
}

export interface Subtask {
  id: string;
  title: string;
  done: boolean;
}

export interface Task extends BaseEntity {
  title: string;
  description: string;
  priority: TaskPriority;
  status: TaskStatus;
  isCompleted: boolean;
  startDate: Date | null;
  dueDate: Date | null; // date+time of the deadline
  reminderAt: Date | null;
  recurrence: Recurrence | null;
  folderId: string | null;
  categoryId: string | null;
  subtasks: Subtask[];
  completedAt: Date | null;
}

export type TaskInput = Partial<
  Pick<
    Task,
    | 'title'
    | 'description'
    | 'priority'
    | 'status'
    | 'startDate'
    | 'dueDate'
    | 'reminderAt'
    | 'recurrence'
    | 'folderId'
    | 'categoryId'
    | 'subtasks'
  >
>;
