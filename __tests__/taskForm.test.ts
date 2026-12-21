import {taskFormSchema, type TaskForm} from '../src/utils/validation';

const ok = (): TaskForm => ({
  title: 'Pay rent',
  description: '',
  priority: 'medium',
  status: 'pending',
  startDate: null,
  dueDate: new Date(2026, 11, 1, 9, 0),
  reminderAt: null,
  recurrence: null,
  folderId: null,
  categoryId: null,
  projectId: null,
  subtasks: [],
  dependsOn: [],
  boardColumn: 'todo',
});
const issues = (v: unknown) => {
  const r = taskFormSchema.safeParse(v);
  return r.success ? [] : r.error.issues.map(i => `${i.path.join('.')}: ${i.message}`);
};

describe('task form validation', () => {
  test('a valid form passes; a title is required and trimmed', () => {
    expect(issues(ok())).toEqual([]);
    expect(issues({...ok(), title: '   '})).toEqual(['title: Title is required']);
    expect(taskFormSchema.parse({...ok(), title: '  Hi  '}).title).toBe('Hi');
    expect(issues({...ok(), title: 'x'.repeat(301)})).toEqual(['title: Max 300 characters']);
  });

  test('due date must not be before the start date', () => {
    expect(issues({...ok(), startDate: new Date(2026, 11, 5), dueDate: new Date(2026, 11, 1)})).toEqual(['dueDate: Due date is before the start date']);
    expect(issues({...ok(), startDate: new Date(2026, 11, 1, 9, 0), dueDate: new Date(2026, 11, 1, 9, 0)})).toEqual([]);
  });

  test('repeat needs a due date; custom repeat needs a unit; interval bounds', () => {
    const daily = {freq: 'daily', interval: 1} as const;
    expect(issues({...ok(), dueDate: null, recurrence: daily})).toEqual(['recurrence: Set a due date to make this task repeat']);
    expect(issues({...ok(), recurrence: {freq: 'custom', interval: 2}})).toEqual(['recurrence.unit: Choose a unit']);
    expect(issues({...ok(), recurrence: {freq: 'custom', interval: 2, unit: 'week'}})).toEqual([]);
    expect(issues({...ok(), recurrence: {freq: 'daily', interval: 0}}).length).toBeGreaterThan(0);
    expect(issues({...ok(), recurrence: {freq: 'daily', interval: 366}}).length).toBeGreaterThan(0);
    expect(issues({...ok(), recurrence: {freq: 'daily', interval: 1.5}}).length).toBeGreaterThan(0);
  });

  test('repeat end date cannot precede the due date; reminder cannot be after the due date', () => {
    expect(issues({...ok(), recurrence: {freq: 'daily', interval: 1, until: new Date(2026, 10, 1)}})).toEqual(['recurrence: Repeat end date is before the due date']);
    expect(issues({...ok(), reminderAt: new Date(2026, 11, 2)})).toEqual(['reminderAt: Reminder is after the due date']);
    expect(issues({...ok(), reminderAt: new Date(2026, 11, 1, 8, 0)})).toEqual([]);
  });

  test('subtasks: non-empty titles and a maximum of 100', () => {
    expect(issues({...ok(), subtasks: [{id: 'a', title: ' ', done: false}]}).length).toBeGreaterThan(0);
    expect(issues({...ok(), subtasks: Array.from({length: 101}, (_, i) => ({id: `s${i}`, title: 't', done: false}))})).toEqual(['subtasks: At most 100 subtasks']);
  });
});
