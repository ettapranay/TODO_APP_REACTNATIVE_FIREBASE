import {MAX_SCHEDULED, openTaskIdsOf, planReminders, reconcile, reminderBody, SNOOZE_PREFIX, TASK_PREFIX} from '../src/reminders/plan';
import type {Task} from '../src/models/task';

const NOW = Date.UTC(2026, 10, 16, 8, 0, 0);
const task = (id: string, over: Partial<Task> = {}): Task =>
  ({
    id, title: `Task ${id}`, description: '', priority: 'medium', status: 'pending', isCompleted: false, startDate: null, dueDate: null,
    reminderAt: new Date(NOW + 3_600_000), recurrence: null, folderId: null, categoryId: null, subtasks: [], completedAt: null,
    version: 1, createdAt: new Date(NOW), updatedAt: new Date(NOW), isDeleted: false, deletedAt: null, ...over,
  }) as Task;
const fmt = (d: Date) => d.toISOString();

describe('planReminders', () => {
  it('plans only open tasks with a future reminder', () => {
    const plan = planReminders(
      [
        task('a'),
        task('past', {reminderAt: new Date(NOW - 1000)}),
        task('none', {reminderAt: null}),
        task('done', {isCompleted: true, status: 'completed'}),
        task('cancelled', {status: 'cancelled'}),
        task('trashed', {isDeleted: true}),
      ],
      NOW,
      fmt,
    );
    expect(plan.map(p => p.id)).toEqual([TASK_PREFIX + 'a']);
  });

  it('does not plan a reminder that is due within the next second (it would fire before it is scheduled)', () => {
    expect(planReminders([task('x', {reminderAt: new Date(NOW + 500)})], NOW, fmt)).toHaveLength(0);
  });

  it('orders soonest first and caps the count', () => {
    const many = Array.from({length: MAX_SCHEDULED + 20}, (_, i) => task(`t${String(i).padStart(3, '0')}`, {reminderAt: new Date(NOW + (1000 - i) * 60_000)}));
    const plan = planReminders(many, NOW, fmt);
    expect(plan).toHaveLength(MAX_SCHEDULED);
    expect(plan[0].at).toBeLessThan(plan[1].at);
    expect(plan[0].taskId).toBe('t' + String(MAX_SCHEDULED + 19).padStart(3, '0')); // the latest index has the earliest time
  });

  it('puts the due time and priority in the body, falls back to the description', () => {
    const due = new Date(NOW + 7_200_000);
    expect(reminderBody({dueDate: due, description: 'x', priority: 'urgent'}, fmt)).toBe(`Due ${due.toISOString()} · Urgent`);
    expect(reminderBody({dueDate: null, description: '  call   the\nbank ', priority: 'low'}, fmt)).toBe('call the bank');
    expect(reminderBody({dueDate: null, description: '', priority: 'low'}, fmt)).toBe('Task reminder');
  });

  it('uses "Task" for an empty title', () => {
    expect(planReminders([task('a', {title: '  '})], NOW, fmt)[0].title).toBe('Task');
  });
});

describe('reconcile', () => {
  const wanted = planReminders([task('a'), task('b')], NOW, fmt);

  it('schedules everything on a clean slate and cancels nothing', () => {
    const r = reconcile([], wanted, openTaskIdsOf([task('a'), task('b')]));
    expect(r.schedule.map(s => s.id)).toEqual([TASK_PREFIX + 'a', TASK_PREFIX + 'b']);
    expect(r.cancel).toEqual([]);
  });

  it('does nothing when nothing changed', () => {
    const pending = wanted.map(w => ({id: w.id, sig: w.sig}));
    expect(reconcile(pending, wanted, openTaskIdsOf([task('a'), task('b')]))).toEqual({schedule: [], cancel: []});
  });

  it('reschedules a reminder whose time or text changed', () => {
    const pending = wanted.map(w => ({id: w.id, sig: w.id === TASK_PREFIX + 'a' ? 'old' : w.sig}));
    expect(reconcile(pending, wanted, new Set(['a', 'b'])).schedule.map(s => s.id)).toEqual([TASK_PREFIX + 'a']);
  });

  it('cancels a reminder when its task was completed, deleted or lost its reminder', () => {
    const pending = [{id: TASK_PREFIX + 'gone', sig: 's'}, ...wanted.map(w => ({id: w.id, sig: w.sig}))];
    expect(reconcile(pending, wanted, new Set(['a', 'b'])).cancel).toEqual([TASK_PREFIX + 'gone']);
  });

  it('keeps a snooze while the task is open and cancels it when the task is done', () => {
    const pending = [{id: SNOOZE_PREFIX + 'a'}, {id: SNOOZE_PREFIX + 'done'}];
    expect(reconcile(pending, [], new Set(['a'])).cancel).toEqual([SNOOZE_PREFIX + 'done']);
  });

  it('ignores notifications that are not ours', () => {
    expect(reconcile([{id: 'something-else'}], [], new Set())).toEqual({schedule: [], cancel: []});
  });
});
