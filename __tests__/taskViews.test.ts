import {addCalendarDays, bucketOf, combineDateTime, dateOnlyDue, dayRange, hasDueTime, formatDue, isOverdue, isSameDay, monthRange, startOfDay, startOfTomorrow} from '../src/utils/taskViews';

const d = (y: number, m: number, day: number, h = 0, mi = 0) => new Date(y, m - 1, day, h, mi, 0, 0);
const now = d(2026, 11, 14, 15, 30); // Sat 14 Nov 2026, 15:30

describe('task view helpers', () => {
  test('day and month boundaries are local and half-open', () => {
    const [s, e] = dayRange(now);
    expect(s).toEqual(d(2026, 11, 14, 0, 0));
    expect(e).toEqual(d(2026, 11, 15, 0, 0));
    expect(startOfTomorrow(now)).toEqual(d(2026, 11, 15));
    const [ms, me] = monthRange(d(2026, 12, 31, 23, 59));
    expect(ms).toEqual(d(2026, 12, 1));
    expect(me).toEqual(d(2027, 1, 1));
    expect(startOfDay(d(2026, 11, 14, 23, 59))).toEqual(d(2026, 11, 14));
    expect(addCalendarDays(d(2026, 11, 30, 10), 1)).toEqual(d(2026, 12, 1, 10));
  });

  test('a task due at 23:59 today is today, at 00:00 tomorrow is tomorrow', () => {
    expect(bucketOf(d(2026, 11, 14, 23, 59), now)).toBe('today');
    expect(bucketOf(d(2026, 11, 15, 0, 0), now)).toBe('tomorrow');
    expect(bucketOf(d(2026, 11, 16, 0, 0), now)).toBe('later');
    expect(bucketOf(d(2026, 11, 13, 23, 59), now)).toBe('overdue');
    expect(bucketOf(null, now)).toBe('none');
  });

  test('overdue means due time has passed and not completed', () => {
    expect(isOverdue(d(2026, 11, 14, 9, 0), false, now)).toBe(true);
    expect(isOverdue(d(2026, 11, 14, 18, 0), false, now)).toBe(false);
    expect(isOverdue(d(2026, 11, 14, 9, 0), true, now)).toBe(false);
    expect(isOverdue(null, false, now)).toBe(false);
  });

  test('due labels', () => {
    expect(formatDue(d(2026, 11, 14, 17, 0), now)).toMatch(/^Today, /);
    expect(formatDue(d(2026, 11, 15, 23, 59), now)).toBe('Tomorrow'); // 23:59 = date-only due date
    expect(formatDue(d(2026, 11, 13, 8, 15), now)).toMatch(/^Yesterday, /);
    expect(formatDue(d(2026, 11, 20), now)).not.toMatch(/Today|Tomorrow/);
    expect(formatDue(d(2027, 1, 5), now)).toMatch(/2027/); // other year shows the year
  });

  test('combineDateTime and isSameDay', () => {
    expect(combineDateTime(d(2026, 11, 14, 3, 3), d(2000, 1, 1, 17, 45))).toEqual(d(2026, 11, 14, 17, 45));
    expect(combineDateTime(d(2026, 11, 14, 3, 3), null)).toEqual(d(2026, 11, 14, 23, 59)); // date-only due = end of day
    expect(isOverdue(dateOnlyDue(d(2026, 11, 14)), false, now)).toBe(false); // a date-only task due today is NOT overdue at 15:30
    expect(isOverdue(dateOnlyDue(d(2026, 11, 13)), false, now)).toBe(true);
    expect(hasDueTime(d(2026, 11, 14, 9, 0))).toBe(true);
    expect(hasDueTime(dateOnlyDue(d(2026, 11, 14)))).toBe(false);
    expect(isSameDay(d(2026, 11, 14, 1), d(2026, 11, 14, 23))).toBe(true);
    expect(isSameDay(d(2026, 11, 14), d(2026, 11, 15))).toBe(false);
  });
});
