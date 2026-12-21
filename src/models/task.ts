import type {BaseEntity, Recurrence} from './common';

export type {Recurrence, RecurrenceFreq} from './common';

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';
/** Kanban column for an OPEN task. A completed task's column is derived (always the virtual "Completed" column), not stored. */
export type BoardColumn = 'backlog' | 'todo' | 'in_progress' | 'review';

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
  projectId: string | null;
  subtasks: Subtask[];
  /** Ids of other tasks that must be completed before this one can be. Max 20. */
  dependsOn: string[];
  boardColumn: BoardColumn;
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
    | 'projectId'
    | 'subtasks'
    | 'dependsOn'
    | 'boardColumn'
  >
>;
