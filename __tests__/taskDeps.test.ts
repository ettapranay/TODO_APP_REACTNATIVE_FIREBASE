import type {Task} from '../src/models/task';
import {bucketOf, blockingTitles, canAddDependency, groupByColumn, isBlocked, KANBAN_COLUMNS, MAX_DEPENDENCIES} from '../src/utils/taskDeps';

const task = (o: Partial<Task> & {id: string}): Task => ({
  createdAt: new Date(),
  updatedAt: new Date(),
  version: 1,
  isDeleted: false,
  deletedAt: null,
  title: o.id,
  description: '',
  priority: 'medium',
  status: 'pending',
  isCompleted: false,
  startDate: null,
  dueDate: null,
  reminderAt: null,
  recurrence: null,
  folderId: null,
  categoryId: null,
  projectId: null,
  subtasks: [],
  dependsOn: [],
  boardColumn: 'todo',
  completedAt: null,
  ...o,
});

describe('blockingTitles / isBlocked', () => {
  test('not blocked when dependsOn is empty', () => {
    const t = task({id: 'a'});
    expect(isBlocked(t, new Map())).toBe(false);
    expect(blockingTitles(t, new Map())).toEqual([]);
  });
  test('blocked while a dependency is open', () => {
    const dep = task({id: 'dep', title: 'Write draft'});
    const t = task({id: 'a', dependsOn: ['dep']});
    const byId = new Map([['dep', dep]]);
    expect(isBlocked(t, byId)).toBe(true);
    expect(blockingTitles(t, byId)).toEqual(['Write draft']);
  });
  test('not blocked once every dependency is completed', () => {
    const dep = task({id: 'dep', isCompleted: true, status: 'completed'});
    const t = task({id: 'a', dependsOn: ['dep']});
    expect(isBlocked(t, new Map([['dep', dep]]))).toBe(false);
  });
  test('a dependency that was hard-deleted (missing) or trashed does not block', () => {
    const trashed = task({id: 'dep', isDeleted: true});
    const t = task({id: 'a', dependsOn: ['dep', 'missing']});
    expect(isBlocked(t, new Map([['dep', trashed]]))).toBe(false);
  });
});

describe('canAddDependency', () => {
  test('a task may not depend on itself', () => {
    expect(canAddDependency('a', 'a', new Map())).toBe(false);
  });
  test('a task may not depend on something that already depends on it (direct cycle)', () => {
    const dep = task({id: 'dep', dependsOn: ['a']});
    expect(canAddDependency('a', 'dep', new Map([['dep', dep]]))).toBe(false);
  });
  test('otherwise allowed, including when creating a brand new task (taskId is null)', () => {
    const dep = task({id: 'dep'});
    expect(canAddDependency('a', 'dep', new Map([['dep', dep]]))).toBe(true);
    expect(canAddDependency(null, 'dep', new Map([['dep', dep]]))).toBe(true);
  });
});

describe('bucketOf / groupByColumn', () => {
  test('a completed task always lands in the virtual "completed" bucket, regardless of boardColumn', () => {
    expect(bucketOf({isCompleted: true, boardColumn: 'in_progress'})).toBe('completed');
  });
  test('an open task uses its stored boardColumn', () => {
    expect(bucketOf({isCompleted: false, boardColumn: 'review'})).toBe('review');
  });
  test('groupByColumn buckets every task, including empty columns', () => {
    const tasks = [
      task({id: 'a', boardColumn: 'todo'}),
      task({id: 'b', boardColumn: 'todo'}),
      task({id: 'c', boardColumn: 'in_progress', isCompleted: true}),
    ];
    const grouped = groupByColumn(tasks);
    expect(grouped.todo.map(t => t.id)).toEqual(['a', 'b']);
    expect(grouped.completed.map(t => t.id)).toEqual(['c']);
    expect(grouped.backlog).toEqual([]);
    expect(grouped.review).toEqual([]);
  });
});

test('KANBAN_COLUMNS has exactly the four open-task columns, backlog first', () => {
  expect(KANBAN_COLUMNS.map(c => c.key)).toEqual(['backlog', 'todo', 'in_progress', 'review']);
});

test('MAX_DEPENDENCIES matches the payload cap', () => {
  expect(MAX_DEPENDENCIES).toBe(20);
});
