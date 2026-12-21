import {EVENT_PREFIX, MAX_SCHEDULED, openTaskIdsOf, planEventReminders, planReminders, reconcile, reminderBody, SNOOZE_PREFIX, TASK_PREFIX} from '../src/reminders/plan';
import type {Task} from '../src/models/task';
import type {Event} from '../src/models/event';

const NOW = Date.UTC(2026, 10, 16, 8, 0, 0);
const task = (id: string, over: Partial<Task> = {}): Task =>
  ({
    id, title: `Task ${id}`, description: '', priority: 'medium', status: 'pending', isCompleted: false, startDate: null, dueDate: null,
    reminderAt: new Date(NOW + 3_600_000), recurrence: null, folderId: null, categoryId: null, projectId: null, subtasks: [], dependsOn: [],
    boardColumn: 'todo', completedAt: null, version: 1, createdAt: new Date(NOW), updatedAt: new Date(NOW), isDeleted: false, deletedAt: null, ...over,
  }) as Task;
const event = (id: string, over: Partial<Event> = {}): Event =>
  ({
    id, title: `Event ${id}`, description: '', startAt: new Date(NOW + 7_200_000), endAt: new Date(NOW + 10_800_000), allDay: false,
    location: '', color: '#000', folderId: null, reminderAt: new Date(NOW + 3_600_000), recurrence: null,
    version: 1, createdAt: new Date(NOW), updatedAt: new Date(NOW), isDeleted: false, deletedAt: null, ...over,
  }) as Event;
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

describe('planEventReminders', () => {
  it('plans only non-deleted events with a future reminder, soonest first', () => {
    const plan = planEventReminders([event('a'), event('past', {reminderAt: new Date(NOW - 1000)}), event('none', {reminderAt: null}), event('trashed', {isDeleted: true})], NOW, fmt);
    expect(plan.map(p => p.id)).toEqual([EVENT_PREFIX + 'a']);
  });

  it('puts the start time and location in the body', () => {
    const start = new Date(NOW + 7_200_000);
    const plan = planEventReminders([event('a', {startAt: start, location: 'Room 2'})], NOW, fmt);
    expect(plan[0].body).toBe(`Starts ${start.toISOString()} · Room 2`);
  });

  it('a recurring event only plans one reminder (the series, not each occurrence)', () => {
    const plan = planEventReminders([event('a', {recurrence: {freq: 'daily', interval: 1}})], NOW, fmt);
    expect(plan).toHaveLength(1);
  });
});

describe('reconcile (mixed task + event reminders)', () => {
  it('cancels an event reminder whose event was deleted or lost its reminder, alongside task cancellation', () => {
    const wanted = planReminders([task('a')], NOW, fmt);
    const pending = [{id: EVENT_PREFIX + 'gone', sig: 's'}, ...wanted.map(w => ({id: w.id, sig: w.sig}))];
    expect(reconcile(pending, wanted, new Set(['a'])).cancel).toEqual([EVENT_PREFIX + 'gone']);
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
