import {computeReminder, inferReminderMode, type ReminderMode} from '../src/utils/reminderPresets';

const d = (y: number, m: number, day: number, h = 0, mi = 0) => new Date(y, m - 1, day, h, mi, 0, 0);
const due = d(2026, 11, 20, 17, 30);

describe('reminder presets', () => {
  test('relative presets are computed from the due date', () => {
    expect(computeReminder('atDue', due, null)).toEqual(due);
    expect(computeReminder('10m', due, null)).toEqual(d(2026, 11, 20, 17, 20));
    expect(computeReminder('1h', due, null)).toEqual(d(2026, 11, 20, 16, 30));
    expect(computeReminder('1d', due, null)).toEqual(d(2026, 11, 19, 17, 30));
    expect(computeReminder('morning', due, null)).toEqual(d(2026, 11, 20, 9, 0));
    expect(computeReminder('none', due, d(2026, 1, 1))).toBeNull();
  });

  test('relative presets need a due date; custom does not', () => {
    expect(computeReminder('1h', null, null)).toBeNull();
    expect(computeReminder('custom', null, d(2026, 11, 1, 8, 0))).toEqual(d(2026, 11, 1, 8, 0));
  });

  test('changing the due date moves a relative reminder with it', () => {
    const later = d(2026, 12, 1, 10, 0);
    expect(computeReminder('1h', later, null)).toEqual(d(2026, 12, 1, 9, 0));
  });

  test('an existing reminder is recognised as its preset, otherwise custom', () => {
    const modes: ReminderMode[] = ['atDue', '10m', '1h', '1d', 'morning'];
    for (const m of modes) expect(inferReminderMode(computeReminder(m, due, null), due)).toBe(m);
    expect(inferReminderMode(null, due)).toBe('none');
    expect(inferReminderMode(d(2026, 11, 20, 12, 7), due)).toBe('custom');
    expect(inferReminderMode(d(2026, 11, 20, 12, 7), null)).toBe('custom');
  });
});
