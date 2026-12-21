import type {Habit, HabitEntry} from '../src/models/habit';
import {MAX_HABIT_ENTRIES, bestStreak, currentStreak, dateKey, isDueOn, missedCount, todayKey, toggleEntry} from '../src/utils/habits';

const d = (y: number, m: number, day: number) => new Date(y, m - 1, day);
const base: Pick<Habit, 'frequency' | 'byWeekday' | 'byMonthday' | 'entries'> = {frequency: 'daily', byWeekday: [], byMonthday: [], entries: []};
const entries = (days: {d: Date; done: boolean}[]): HabitEntry[] => days.map(x => ({date: dateKey(x.d), done: x.done}));

describe('dateKey / todayKey', () => {
  test('formats as YYYY-MM-DD using local fields', () => {
    expect(dateKey(d(2026, 1, 5))).toBe('2026-01-05');
    expect(dateKey(d(2026, 11, 30))).toBe('2026-11-30');
  });
  test('todayKey defaults to now', () => {
    expect(todayKey(d(2026, 3, 2))).toBe('2026-03-02');
  });
});

describe('isDueOn', () => {
  test('daily is due every day', () => {
    expect(isDueOn({...base, frequency: 'daily'}, d(2026, 11, 14))).toBe(true);
    expect(isDueOn({...base, frequency: 'daily'}, d(2026, 11, 15))).toBe(true);
  });
  test('weekly is due only on the selected weekdays (2026-11-16 is a Monday)', () => {
    const h = {...base, frequency: 'weekly' as const, byWeekday: [1, 3, 5]}; // Mon/Wed/Fri
    expect(isDueOn(h, d(2026, 11, 16))).toBe(true); // Mon
    expect(isDueOn(h, d(2026, 11, 17))).toBe(false); // Tue
    expect(isDueOn(h, d(2026, 11, 18))).toBe(true); // Wed
  });
  test('weekly with no days chosen falls back to every day', () => {
    expect(isDueOn({...base, frequency: 'weekly', byWeekday: []}, d(2026, 11, 17))).toBe(true);
  });
  test('monthly is due only on the selected day(s) of the month', () => {
    const h = {...base, frequency: 'monthly' as const, byMonthday: [1, 15]};
    expect(isDueOn(h, d(2026, 11, 1))).toBe(true);
    expect(isDueOn(h, d(2026, 11, 2))).toBe(false);
    expect(isDueOn(h, d(2026, 11, 15))).toBe(true);
  });
});

describe('toggleEntry', () => {
  test('inserts a new done entry, keeps the list sorted', () => {
    const next = toggleEntry([{date: '2026-11-10', done: true}], '2026-11-05');
    expect(next.map(e => e.date)).toEqual(['2026-11-05', '2026-11-10']);
    expect(next[0].done).toBe(true);
  });
  test('flips an existing entry', () => {
    const once = toggleEntry([], '2026-11-10');
    expect(once).toEqual([{date: '2026-11-10', done: true}]);
    const twice = toggleEntry(once, '2026-11-10');
    expect(twice).toEqual([{date: '2026-11-10', done: false}]);
  });
  test('caps at MAX_HABIT_ENTRIES, dropping the oldest', () => {
    const many: HabitEntry[] = Array.from({length: MAX_HABIT_ENTRIES}, (_, i) => ({date: dateKey(d(2026, 1, 1 + i)), done: true}));
    const next = toggleEntry(many, dateKey(d(2027, 6, 1)));
    expect(next).toHaveLength(MAX_HABIT_ENTRIES);
    expect(next[0].date).not.toBe(many[0].date); // the oldest entry was evicted
    expect(next.at(-1)!.date).toBe(dateKey(d(2027, 6, 1)));
  });
});

describe('currentStreak', () => {
  test('counts consecutive done days ending yesterday when today is not answered yet', () => {
    const h = {...base, entries: entries([{d: d(2026, 11, 11), done: true}, {d: d(2026, 11, 12), done: true}, {d: d(2026, 11, 13), done: true}])};
    expect(currentStreak(h, d(2026, 11, 14))).toBe(3);
  });
  test('includes today when today is already done', () => {
    const h = {...base, entries: entries([{d: d(2026, 11, 12), done: true}, {d: d(2026, 11, 13), done: true}, {d: d(2026, 11, 14), done: true}])};
    expect(currentStreak(h, d(2026, 11, 14))).toBe(3);
  });
  test('an explicit miss breaks the streak', () => {
    const h = {...base, entries: entries([{d: d(2026, 11, 12), done: true}, {d: d(2026, 11, 13), done: false}])};
    expect(currentStreak(h, d(2026, 11, 14))).toBe(0);
  });
  test('no history at all is a zero streak', () => {
    expect(currentStreak({...base, entries: []}, d(2026, 11, 14))).toBe(0);
  });
});

describe('bestStreak', () => {
  test('finds the longest run anywhere in the history, not just the latest', () => {
    const h = {
      ...base,
      entries: entries([
        {d: d(2026, 11, 1), done: true},
        {d: d(2026, 11, 2), done: true},
        {d: d(2026, 11, 3), done: false},
        {d: d(2026, 11, 4), done: true},
        {d: d(2026, 11, 5), done: true},
        {d: d(2026, 11, 6), done: true},
        {d: d(2026, 11, 7), done: false},
      ]),
    };
    expect(bestStreak(h)).toBe(3);
  });
  test('empty history has no streak', () => {
    expect(bestStreak({...base, entries: []})).toBe(0);
  });
});

describe('missedCount', () => {
  test('counts due days with no done entry in the range', () => {
    const h = {...base, entries: entries([{d: d(2026, 11, 1), done: true}, {d: d(2026, 11, 3), done: false}])};
    // 2026-11-01..2026-11-05: due every day (daily); day1 done, day2 no entry (missed), day3 explicit miss, day4/5 no entry (missed)
    expect(missedCount(h, d(2026, 11, 1), d(2026, 11, 5))).toBe(4);
  });
  test('non-due days are never counted as missed', () => {
    const h = {...base, frequency: 'weekly' as const, byWeekday: [1], entries: []}; // Mondays only
    // 2026-11-16 (Mon) through 2026-11-22 (Sun): only one due day in range, and it was missed
    expect(missedCount(h, d(2026, 11, 16), d(2026, 11, 22))).toBe(1);
  });
});
