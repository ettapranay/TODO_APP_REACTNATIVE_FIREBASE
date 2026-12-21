import {conflictingEventIds, groupByDay, itemsInRange, occurrencesInRange, overlaps, type CalendarItem} from '../src/utils/events';
import type {Event} from '../src/models/event';
import type {Task} from '../src/models/task';

const d = (y: number, m: number, day: number, h = 0, min = 0) => new Date(y, m, day, h, min);

const event = (id: string, over: Partial<Event> = {}): Event =>
  ({
    id, title: `Event ${id}`, description: '', startAt: d(2026, 0, 10, 9, 0), endAt: d(2026, 0, 10, 10, 0), allDay: false,
    location: '', color: '#000', folderId: null, reminderAt: null, recurrence: null,
    version: 1, createdAt: d(2026, 0, 1), updatedAt: d(2026, 0, 1), isDeleted: false, deletedAt: null, ...over,
  }) as Event;

const task = (id: string, over: Partial<Task> = {}): Task =>
  ({
    id, title: `Task ${id}`, description: '', priority: 'medium', status: 'pending', isCompleted: false, startDate: null,
    dueDate: null, reminderAt: null, recurrence: null, folderId: null, categoryId: null, projectId: null, subtasks: [],
    dependsOn: [], boardColumn: 'todo', completedAt: null, version: 1, createdAt: d(2026, 0, 1), updatedAt: d(2026, 0, 1),
    isDeleted: false, deletedAt: null, ...over,
  }) as Task;

describe('occurrencesInRange', () => {
  it('returns the single occurrence of a non-recurring event when it overlaps the range', () => {
    const e = event('a');
    expect(occurrencesInRange(e, d(2026, 0, 10), d(2026, 0, 11))).toEqual([{start: e.startAt, end: e.endAt}]);
    expect(occurrencesInRange(e, d(2026, 0, 11), d(2026, 0, 12))).toEqual([]);
  });

  it('expands a recurring event across a range, keeping each occurrence duration', () => {
    const e = event('a', {recurrence: {freq: 'daily', interval: 1}});
    const occ = occurrencesInRange(e, d(2026, 0, 10), d(2026, 0, 13));
    expect(occ.map(o => o.start.getDate())).toEqual([10, 11, 12]);
    expect(occ.every(o => o.end.getTime() - o.start.getTime() === 3_600_000)).toBe(true);
  });

  it('stops expanding once "until" has passed', () => {
    const e = event('a', {recurrence: {freq: 'daily', interval: 1, until: d(2026, 0, 11, 23, 59)}});
    const occ = occurrencesInRange(e, d(2026, 0, 10), d(2026, 0, 20));
    expect(occ.map(o => o.start.getDate())).toEqual([10, 11]);
  });

  it('includes an occurrence that only partially overlaps the range boundary', () => {
    const e = event('a', {startAt: d(2026, 0, 10, 23, 0), endAt: d(2026, 0, 11, 1, 0)});
    expect(occurrencesInRange(e, d(2026, 0, 10), d(2026, 0, 11))).toHaveLength(1);
    expect(occurrencesInRange(e, d(2026, 0, 11), d(2026, 0, 12))).toHaveLength(1);
    expect(occurrencesInRange(e, d(2026, 0, 12), d(2026, 0, 13))).toHaveLength(0);
  });
});

describe('itemsInRange / groupByDay', () => {
  it('merges event occurrences with tasks due in range, sorted by start time', () => {
    const items = itemsInRange(
      [event('e1', {startAt: d(2026, 0, 10, 14, 0), endAt: d(2026, 0, 10, 15, 0)})],
      [task('t1', {dueDate: d(2026, 0, 10, 9, 0)}), task('t2', {dueDate: null}), task('t3', {dueDate: d(2026, 0, 15)})],
      d(2026, 0, 10),
      d(2026, 0, 11),
    );
    expect(items.map(i => (i.kind === 'task' ? i.task.id : i.event.id))).toEqual(['t1', 'e1']);
  });

  it('groups items by local day', () => {
    const items: CalendarItem[] = [{kind: 'task', task: task('t1', {dueDate: d(2026, 0, 10, 9, 0)})}, {kind: 'task', task: task('t2', {dueDate: d(2026, 0, 11, 9, 0)})}];
    const grouped = groupByDay(items);
    expect(grouped.size).toBe(2);
    expect(grouped.get(d(2026, 0, 10).getTime())?.length).toBe(1);
  });
});

describe('overlaps / conflictingEventIds', () => {
  it('detects overlapping ranges and leaves adjacent (touching) ranges as non-conflicting', () => {
    expect(overlaps(d(2026, 0, 10, 9), d(2026, 0, 10, 10), d(2026, 0, 10, 9, 30), d(2026, 0, 10, 10, 30))).toBe(true);
    expect(overlaps(d(2026, 0, 10, 9), d(2026, 0, 10, 10), d(2026, 0, 10, 10), d(2026, 0, 10, 11))).toBe(false);
  });

  it('flags two overlapping events and leaves a non-overlapping one alone', () => {
    const items: CalendarItem[] = [
      {kind: 'event', event: event('a'), start: d(2026, 0, 10, 9, 0), end: d(2026, 0, 10, 10, 0)},
      {kind: 'event', event: event('b'), start: d(2026, 0, 10, 9, 30), end: d(2026, 0, 10, 10, 30)},
      {kind: 'event', event: event('c'), start: d(2026, 0, 10, 11, 0), end: d(2026, 0, 10, 12, 0)},
    ];
    expect(conflictingEventIds(items)).toEqual(new Set(['a', 'b']));
  });

  it('never flags a task (tasks have no duration)', () => {
    const items: CalendarItem[] = [
      {kind: 'event', event: event('a'), start: d(2026, 0, 10, 9, 0), end: d(2026, 0, 10, 10, 0)},
      {kind: 'task', task: task('t1', {dueDate: d(2026, 0, 10, 9, 30)})},
    ];
    expect(conflictingEventIds(items)).toEqual(new Set());
  });
});
