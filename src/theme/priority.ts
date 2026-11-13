import type {TaskPriority, TaskStatus} from '../models/task';

export const PRIORITIES: {key: TaskPriority; label: string; color: string}[] = [
  {key: 'low', label: 'Low', color: '#78909C'},
  {key: 'medium', label: 'Medium', color: '#1E88E5'},
  {key: 'high', label: 'High', color: '#F57C00'},
  {key: 'urgent', label: 'Urgent', color: '#D32F2F'},
];
export const priorityColor = (p: TaskPriority) => PRIORITIES.find(x => x.key === p)?.color ?? '#78909C';
export const priorityLabel = (p: TaskPriority) => PRIORITIES.find(x => x.key === p)?.label ?? p;

export const STATUSES: {key: TaskStatus; label: string}[] = [
  {key: 'pending', label: 'Pending'},
  {key: 'in_progress', label: 'In progress'},
  {key: 'completed', label: 'Completed'},
  {key: 'cancelled', label: 'Cancelled'},
];
export const statusLabel = (s: TaskStatus) => STATUSES.find(x => x.key === s)?.label ?? s;
