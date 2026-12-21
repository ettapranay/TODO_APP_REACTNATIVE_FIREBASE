// Pure goal-progress logic (no React Native / Firebase imports).
import type {Goal} from '../models/goal';
import type {Task} from '../models/task';

export const clampPercent = (n: number): number => Math.max(0, Math.min(100, Math.round(Number.isFinite(n) ? n : 0)));

/** Percent of `linkedTaskIds` that are completed tasks (0 when there are no linked tasks, never NaN). */
export function progressFromTasks(linkedTaskIds: string[], tasks: Task[]): number {
  if (!linkedTaskIds.length) return 0;
  const byId = new Map(tasks.map(t => [t.id, t]));
  const done = linkedTaskIds.filter(id => byId.get(id)?.isCompleted).length;
  return clampPercent((done / linkedTaskIds.length) * 100);
}

/** The progress to display for a goal: manual value, or computed from its linked tasks. */
export function resolvedProgress(goal: Pick<Goal, 'progressMode' | 'manualProgressPercent' | 'linkedTaskIds'>, tasks: Task[]): number {
  return goal.progressMode === 'manual' ? clampPercent(goal.manualProgressPercent) : progressFromTasks(goal.linkedTaskIds, tasks);
}
