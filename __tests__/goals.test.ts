import type {Task} from '../src/models/task';
import {clampPercent, progressFromTasks, resolvedProgress} from '../src/utils/goals';

const task = (id: string, isCompleted: boolean): Task => ({
  id,
  createdAt: new Date(),
  updatedAt: new Date(),
  version: 1,
  isDeleted: false,
  deletedAt: null,
  title: id,
  description: '',
  priority: 'medium',
  status: isCompleted ? 'completed' : 'pending',
  isCompleted,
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
});

describe('clampPercent', () => {
  test('clamps to 0..100 and rounds', () => {
    expect(clampPercent(-5)).toBe(0);
    expect(clampPercent(150)).toBe(100);
    expect(clampPercent(33.6)).toBe(34);
    expect(clampPercent(NaN)).toBe(0);
  });
});

describe('progressFromTasks', () => {
  test('percent of linked tasks that are completed', () => {
    const tasks = [task('a', true), task('b', false), task('c', true), task('d', false)];
    expect(progressFromTasks(['a', 'b', 'c', 'd'], tasks)).toBe(50);
    expect(progressFromTasks(['a', 'c'], tasks)).toBe(100);
    expect(progressFromTasks(['b', 'd'], tasks)).toBe(0);
  });
  test('no linked tasks is 0%, never NaN', () => {
    expect(progressFromTasks([], [])).toBe(0);
  });
  test('a linked task that no longer exists (e.g. hard-deleted) does not count as done', () => {
    expect(progressFromTasks(['missing'], [task('a', true)])).toBe(0);
  });
});

describe('resolvedProgress', () => {
  test('manual mode uses manualProgressPercent, clamped', () => {
    expect(resolvedProgress({progressMode: 'manual', manualProgressPercent: 40, linkedTaskIds: []}, [])).toBe(40);
    expect(resolvedProgress({progressMode: 'manual', manualProgressPercent: 999, linkedTaskIds: []}, [])).toBe(100);
  });
  test('fromTasks mode ignores manualProgressPercent and computes from linked tasks', () => {
    const tasks = [task('a', true), task('b', false)];
    expect(resolvedProgress({progressMode: 'fromTasks', manualProgressPercent: 0, linkedTaskIds: ['a', 'b']}, tasks)).toBe(50);
  });
});
