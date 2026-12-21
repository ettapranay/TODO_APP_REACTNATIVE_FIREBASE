import {clampRetention, countByKind, daysLeft, daysLeftLabel, isExpired, retentionCutoff, sortTrash, type TrashEntry} from '../src/utils/trash';

const day = 86_400_000;
const now = new Date(2026, 10, 14, 12, 0, 0);
const ago = (ms: number) => new Date(now.getTime() - ms);

describe('trash retention', () => {
  test('retention is clamped to 1..365 days and falls back to 30 for garbage', () => {
    expect(clampRetention(0)).toBe(1);
    expect(clampRetention(-5)).toBe(1);
    expect(clampRetention(1000)).toBe(365);
    expect(clampRetention(14.4)).toBe(14);
    expect(clampRetention(NaN)).toBe(30);
  });

  test('cutoff = now minus the retention period', () => {
    expect(retentionCutoff(now, 30).getTime()).toBe(now.getTime() - 30 * day);
    expect(retentionCutoff(now, 0).getTime()).toBe(now.getTime() - day); // clamped to 1 day
  });

  test('expiry boundary: older than the cutoff is expired, exactly at the cutoff is not', () => {
    expect(isExpired(ago(30 * day + 1), now, 30)).toBe(true);
    expect(isExpired(ago(30 * day), now, 30)).toBe(false);
    expect(isExpired(ago(1000), now, 30)).toBe(false);
  });

  test('days left rounds up and never goes below zero', () => {
    expect(daysLeft(ago(0), now, 30)).toBe(30);
    expect(daysLeft(ago(day), now, 30)).toBe(29);
    expect(daysLeft(ago(29 * day + day / 2), now, 30)).toBe(1); // half a day left still shows 1 day
    expect(daysLeft(ago(31 * day), now, 30)).toBe(0);
  });

  test('labels', () => {
    expect(daysLeftLabel(ago(day), now, 30)).toBe('29 days left');
    expect(daysLeftLabel(ago(29 * day + day / 2), now, 30)).toBe('1 day left');
    expect(daysLeftLabel(ago(40 * day), now, 30)).toBe('Deleted soon');
  });

  test('an item that is expired always shows "Deleted soon" (labels and purge agree)', () => {
    for (const h of [0, 12, 24 * 30 - 1, 24 * 30 + 1, 24 * 45]) {
      const t = ago(h * 3_600_000);
      expect(isExpired(t, now, 30)).toBe(daysLeft(t, now, 30) === 0);
    }
  });
});

describe('trash list helpers', () => {
  const e = (kind: TrashEntry['kind'], title: string, ms: number): TrashEntry => ({kind, id: title, title, deletedAt: ago(ms), version: 2});
  test('sorted newest deletion first, ties by title', () => {
    const sorted = sortTrash([e('note', 'b', 3 * day), e('task', 'a', day), e('note', 'c', day), e('folder', 'z', 5 * day)]);
    expect(sorted.map(x => x.title)).toEqual(['a', 'c', 'b', 'z']);
  });
  test('counts per kind', () => {
    expect(countByKind([e('note', 'a', 1), e('note', 'b', 1), e('task', 'c', 1)])).toEqual({note: 2, task: 1, checklist: 0, folder: 0, category: 0, habit: 0, goal: 0, project: 0, event: 0});
  });
});
