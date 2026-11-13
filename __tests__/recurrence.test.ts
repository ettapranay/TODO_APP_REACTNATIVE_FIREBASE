import type {Recurrence} from '../src/models/task';
import {addMonths, describeRecurrence, nextOccurrence, nextOccurrenceAfter, planCompletion, seriesRoot} from '../src/utils/recurrence';

const d = (y: number, m: number, day: number, h = 9, mi = 0) => new Date(y, m - 1, day, h, mi, 0, 0); // month is 1-based here
const iso = (x: Date | null) => (x ? `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')} ${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}` : null);
const rec = (r: Partial<Recurrence> & Pick<Recurrence, 'freq'>): Recurrence => ({interval: 1, ...r});

describe('nextOccurrence', () => {
  test('daily keeps the time of day, including across month and year ends', () => {
    expect(iso(nextOccurrence(d(2026, 11, 14), rec({freq: 'daily'})))).toBe('2026-11-15 09:00');
    expect(iso(nextOccurrence(d(2026, 12, 31, 18, 30), rec({freq: 'daily'})))).toBe('2027-01-01 18:30');
    expect(iso(nextOccurrence(d(2026, 11, 14), rec({freq: 'daily', interval: 3})))).toBe('2026-11-17 09:00');
  });

  test('time of day survives a daylight-saving change (local arithmetic)', () => {
    // Runs in whatever time zone the tests execute in; the wall-clock time must never drift.
    let cur = d(2026, 3, 1, 9, 0);
    for (let i = 0; i < 60; i++) {
      cur = nextOccurrence(cur, rec({freq: 'daily'}))!;
      expect(cur.getHours()).toBe(9);
    }
  });

  test('weekly without weekdays = +7 days; with weekdays picks the next listed day', () => {
    expect(iso(nextOccurrence(d(2026, 11, 14), rec({freq: 'weekly'})))).toBe('2026-11-21 09:00'); // Sat -> Sat
    // Mon 16 Nov 2026, repeat Mon+Wed+Fri
    const mwf = rec({freq: 'weekly', byWeekday: [1, 3, 5]});
    expect(iso(nextOccurrence(d(2026, 11, 16), mwf))).toBe('2026-11-18 09:00');
    expect(iso(nextOccurrence(d(2026, 11, 18), mwf))).toBe('2026-11-20 09:00');
    expect(iso(nextOccurrence(d(2026, 11, 20), mwf))).toBe('2026-11-23 09:00'); // wraps to next week
  });

  test('every 2 weeks on weekdays skips the off week', () => {
    const r = rec({freq: 'weekly', interval: 2, byWeekday: [1, 3]});
    expect(iso(nextOccurrence(d(2026, 11, 16), r))).toBe('2026-11-18 09:00'); // Mon -> Wed same week
    expect(iso(nextOccurrence(d(2026, 11, 18), r))).toBe('2026-11-30 09:00'); // Wed -> Mon two weeks later
  });

  test('monthly clamps to the end of shorter months; yearly handles Feb 29', () => {
    expect(iso(nextOccurrence(d(2026, 1, 31), rec({freq: 'monthly'})))).toBe('2026-02-28 09:00');
    expect(iso(nextOccurrence(d(2028, 1, 31), rec({freq: 'monthly'})))).toBe('2028-02-29 09:00'); // leap year
    expect(iso(nextOccurrence(d(2026, 12, 15), rec({freq: 'monthly'})))).toBe('2027-01-15 09:00');
    expect(iso(addMonths(d(2026, 11, 30), 3))).toBe('2027-02-28 09:00');
    expect(iso(nextOccurrence(d(2028, 2, 29), rec({freq: 'yearly'})))).toBe('2029-02-28 09:00');
    expect(iso(nextOccurrence(d(2026, 6, 10), rec({freq: 'yearly', interval: 2})))).toBe('2028-06-10 09:00');
  });

  test('custom units', () => {
    expect(iso(nextOccurrence(d(2026, 11, 14), rec({freq: 'custom', unit: 'day', interval: 10})))).toBe('2026-11-24 09:00');
    expect(iso(nextOccurrence(d(2026, 11, 14), rec({freq: 'custom', unit: 'month', interval: 6})))).toBe('2027-05-14 09:00');
    expect(nextOccurrence(d(2026, 11, 14), rec({freq: 'custom'}))).toBeNull(); // custom needs a unit
  });

  test('invalid intervals and finished series return null', () => {
    expect(nextOccurrence(d(2026, 11, 14), rec({freq: 'daily', interval: 0}))).toBeNull();
    expect(nextOccurrence(d(2026, 11, 14), rec({freq: 'daily', interval: 400}))).toBeNull();
    expect(nextOccurrence(d(2026, 11, 14), rec({freq: 'daily', until: d(2026, 11, 14, 23, 59)}))).toBeNull();
    expect(iso(nextOccurrence(d(2026, 11, 14), rec({freq: 'daily', until: d(2026, 11, 15, 9, 0)})))).toBe('2026-11-15 09:00'); // inclusive
  });

  test('nextOccurrenceAfter skips occurrences already in the past', () => {
    expect(iso(nextOccurrenceAfter(d(2026, 11, 1), rec({freq: 'daily'}), d(2026, 11, 14, 12, 0)))).toBe('2026-11-15 09:00');
    expect(nextOccurrenceAfter(d(2026, 11, 1), rec({freq: 'daily', until: d(2026, 11, 5)}), d(2026, 11, 14))).toBeNull();
  });
});

describe('planCompletion', () => {
  const base = {
    id: 'abc123',
    title: 'Water plants',
    description: 'Balcony',
    priority: 'high' as const,
    startDate: d(2026, 11, 13),
    dueDate: d(2026, 11, 14),
    reminderAt: d(2026, 11, 14, 8, 30),
    recurrence: rec({freq: 'daily'}),
    folderId: 'f1',
    categoryId: null,
    subtasks: [{id: 's1', title: 'Fern', done: true}],
  };

  test('creates the next occurrence with shifted dates and reset subtasks', () => {
    const plan = planCompletion(base, d(2026, 11, 14, 10, 0));
    expect(iso(plan.nextDue)).toBe('2026-11-15 09:00');
    expect(plan.next).toMatchObject({title: 'Water plants', priority: 'high', status: 'pending', folderId: 'f1'});
    expect(iso(plan.next!.startDate!)).toBe('2026-11-14 09:00');
    expect(iso(plan.next!.reminderAt!)).toBe('2026-11-15 08:30');
    expect(plan.next!.subtasks).toEqual([{id: 's1', title: 'Fern', done: false}]);
  });

  test('completing a long-overdue task jumps to the first FUTURE occurrence (no pile of past-due copies)', () => {
    const plan = planCompletion(base, d(2026, 11, 20, 10, 0));
    expect(iso(plan.nextDue)).toBe('2026-11-21 09:00');
  });

  test('the next id is deterministic, so a double completion cannot create duplicates', () => {
    const now = d(2026, 11, 14, 10, 0);
    const a = planCompletion(base, now);
    const b = planCompletion(base, new Date(now.getTime() + 5_000)); // second tap / retry a few seconds later
    expect(a.nextId).toBe(b.nextId);
    expect(a.nextId).toBe(`abc123-${d(2026, 11, 15).getTime()}`);
  });

  test('ids stay short along a series', () => {
    const first = planCompletion(base, d(2026, 11, 14, 10, 0));
    const second = planCompletion({...base, id: first.nextId!, dueDate: first.nextDue}, d(2026, 11, 15, 10, 0));
    expect(seriesRoot(second.nextId!)).toBe('abc123');
    expect(second.nextId!.split('-')).toHaveLength(2);
  });

  test('no next task when not recurring, without a due date, or when the series ended', () => {
    expect(planCompletion({...base, recurrence: null}, new Date()).next).toBeNull();
    expect(planCompletion({...base, dueDate: null}, new Date()).next).toBeNull();
    expect(planCompletion({...base, recurrence: rec({freq: 'daily', until: d(2026, 11, 14, 23, 0)})}, d(2026, 11, 14, 10, 0)).next).toBeNull();
  });
});

describe('describeRecurrence', () => {
  test('human readable summaries', () => {
    expect(describeRecurrence(null)).toBe('Does not repeat');
    expect(describeRecurrence(rec({freq: 'daily'}))).toBe('Every day');
    expect(describeRecurrence(rec({freq: 'weekly', interval: 2, byWeekday: [3, 1]}))).toBe('Every 2 weeks on Mon, Wed');
    expect(describeRecurrence(rec({freq: 'custom', unit: 'month', interval: 3}))).toBe('Every 3 months');
  });
});
