import type {BaseEntity} from './common';

export type GoalStatus = 'active' | 'completed' | 'abandoned';
export type GoalProgressMode = 'manual' | 'fromTasks';

export interface Goal extends BaseEntity {
  title: string;
  description: string;
  targetDate: Date | null;
  status: GoalStatus;
  progressMode: GoalProgressMode;
  manualProgressPercent: number; // 0..100, used when progressMode === 'manual'
  linkedTaskIds: string[]; // max 200, used when progressMode === 'fromTasks'
  folderId: string | null;
}

export type GoalInput = Partial<
  Pick<Goal, 'title' | 'description' | 'targetDate' | 'status' | 'progressMode' | 'manualProgressPercent' | 'linkedTaskIds' | 'folderId'>
>;
