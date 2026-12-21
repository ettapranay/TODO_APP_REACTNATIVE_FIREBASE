// Pure task-dependency logic (no React Native / Firebase imports).
import type {BoardColumn, Task} from '../models/task';

export const MAX_DEPENDENCIES = 20;

/** Titles of `task`'s dependencies that are not completed yet (and still exist / are not trashed). Empty = not blocked. */
export function blockingTitles(task: Pick<Task, 'dependsOn'>, byId: Map<string, Task>): string[] {
  return task.dependsOn
    .map(id => byId.get(id))
    .filter((t): t is Task => !!t && !t.isDeleted && !t.isCompleted)
    .map(t => t.title || 'Untitled task');
}

export const isBlocked = (task: Pick<Task, 'dependsOn'>, byId: Map<string, Task>): boolean => blockingTitles(task, byId).length > 0;

/** A task may not depend on itself, or on a task that already (directly) depends on it. Deeper cycles are not checked. */
export function canAddDependency(taskId: string | null, depId: string, byId: Map<string, Task>): boolean {
  if (depId === taskId) return false;
  const dep = byId.get(depId);
  if (taskId && dep?.dependsOn.includes(taskId)) return false;
  return true;
}

export const KANBAN_COLUMNS: {key: BoardColumn; label: string}[] = [
  {key: 'backlog', label: 'Backlog'},
  {key: 'todo', label: 'To do'},
  {key: 'in_progress', label: 'In progress'},
  {key: 'review', label: 'Review'},
];

export type KanbanBucket = BoardColumn | 'completed';

/** A task's Kanban bucket: completed tasks always show in the virtual "Completed" column, regardless of boardColumn. */
export const bucketOf = (task: Pick<Task, 'isCompleted' | 'boardColumn'>): KanbanBucket => (task.isCompleted ? 'completed' : task.boardColumn);

export function groupByColumn(tasks: Task[]): Record<KanbanBucket, Task[]> {
  const out: Record<KanbanBucket, Task[]> = {backlog: [], todo: [], in_progress: [], review: [], completed: []};
  for (const t of tasks) out[bucketOf(t)].push(t);
  return out;
}
