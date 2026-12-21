import {tasksRepository} from '../../repositories';
import type {BoardColumn, Task, TaskInput, Subtask} from '../../models/task';
import type {Page, PageRequest} from '../../models/common';
import {dayRange, monthRange, startOfTomorrow, type TaskView} from '../../utils/taskViews';
import {groupByColumn, isBlocked, type KanbanBucket} from '../../utils/taskDeps';

export const tasksService = {
  /** One page of tasks for a view. `now` is injected so screens and tests agree on "today". */
  async list(view: TaskView, now: Date, page?: PageRequest): Promise<Page<Task>> {
    switch (view) {
      case 'today': {
        const [s, e] = dayRange(now);
        return tasksRepository.listDueBetween(s, e, page);
      }
      case 'upcoming':
        return tasksRepository.listDueFrom(startOfTomorrow(now), page);
      case 'overdue':
        return tasksRepository.listOverdue(now, page);
      case 'important':
        return tasksRepository.listImportant(page);
      case 'completed':
        return tasksRepository.listCompleted(page);
      case 'blocked':
        return {items: await tasksService.listBlocked(), cursor: null};
      default:
        return tasksRepository.listOpen(page);
    }
  },

  /** Open tasks that cannot be completed yet because a dependency is still open. Not paginated: filtered in memory. */
  async listBlocked(): Promise<Task[]> {
    const all = await tasksRepository.listEverything();
    const byId = new Map(all.map(t => [t.id, t]));
    return all.filter(t => !t.isCompleted && isBlocked(t, byId));
  },

  /** Every open/completed task grouped into its Kanban column (the virtual "Completed" column included). */
  async board(): Promise<Record<KanbanBucket, Task[]>> {
    return groupByColumn(await tasksRepository.listEverything());
  },
  moveToColumn: (t: Task, column: BoardColumn) => tasksRepository.moveToColumn(t, column),

  addDependency(t: Task, depId: string): Promise<void> {
    if (t.dependsOn.includes(depId)) return Promise.resolve();
    return tasksRepository.update(t.id, {dependsOn: [...t.dependsOn, depId]}, t.version);
  },
  removeDependency(t: Task, depId: string): Promise<void> {
    return tasksRepository.update(t.id, {dependsOn: t.dependsOn.filter(id => id !== depId)}, t.version);
  },
  /** Open tasks due in the calendar month of `month` (up to 100). */
  listMonth(month: Date) {
    const [s, e] = monthRange(month);
    return tasksRepository.listDueBetween(s, e, {pageSize: 100});
  },

  get: (id: string) => tasksRepository.get(id),
  create: (input: TaskInput) => tasksRepository.create(input),
  update: (t: Pick<Task, 'id' | 'version'>, patch: TaskInput) => tasksRepository.update(t.id, patch, t.version),
  complete: (t: Task, opts?: {force?: boolean}) => tasksRepository.complete(t, new Date(), opts),
  reopen: (t: Task) => tasksRepository.reopen(t),
  moveToTrash: (t: Task) => tasksRepository.softDelete(t.id, t.version),
  restore: (t: Task) => tasksRepository.restore(t.id, t.version),

  /** Toggles one subtask (immediately persisted). */
  toggleSubtask(t: Task, subtaskId: string) {
    const subtasks: Subtask[] = t.subtasks.map(s => (s.id === subtaskId ? {...s, done: !s.done} : s));
    return tasksRepository.update(t.id, {subtasks}, t.version).then(() => subtasks);
  },

  duplicate: (t: Task) =>
    tasksRepository.create({
      title: `${t.title} (copy)`.slice(0, 300),
      description: t.description,
      priority: t.priority,
      startDate: t.startDate,
      dueDate: t.dueDate,
      reminderAt: t.reminderAt,
      recurrence: t.recurrence,
      folderId: t.folderId,
      categoryId: t.categoryId,
      projectId: t.projectId,
      subtasks: t.subtasks.map(s => ({...s, done: false})),
    }),
};
