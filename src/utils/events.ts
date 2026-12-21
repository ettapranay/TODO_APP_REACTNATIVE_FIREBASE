// Pure calendar logic (no RN/Firebase imports): merging events + tasks for a date range, expanding recurring events, and
// same-day conflict detection. Recurring events are never stored per-occurrence - the series is one document, and every
// view computes which occurrences fall in its visible range from `event.startAt` + `event.recurrence`.
import type {Event} from '../models/event';
import type {Task} from '../models/task';
import {nextOccurrence} from './recurrence';
import {startOfDay} from './taskViews';

const MAX_OCCURRENCES = 2000; // guards a pathological "every day, no until" series against an unbounded loop

export interface Occurrence {
  start: Date;
  end: Date;
}

/** The occurrences of `event` that overlap `[rangeStart, rangeEnd)`, keeping each occurrence's original duration. */
export function occurrencesInRange(event: Pick<Event, 'startAt' | 'endAt' | 'recurrence'>, rangeStart: Date, rangeEnd: Date): Occurrence[] {
  const duration = event.endAt.getTime() - event.startAt.getTime();
  if (!event.recurrence) {
    return event.startAt.getTime() < rangeEnd.getTime() && event.endAt.getTime() > rangeStart.getTime() ? [{start: event.startAt, end: event.endAt}] : [];
  }
  const out: Occurrence[] = [];
  let start: Date | null = event.startAt;
  for (let i = 0; start && i < MAX_OCCURRENCES; i++) {
    const end = new Date(start.getTime() + duration);
    if (start.getTime() >= rangeEnd.getTime()) break;
    if (end.getTime() > rangeStart.getTime()) out.push({start, end});
    start = nextOccurrence(start, event.recurrence);
  }
  return out;
}

export type CalendarItem = {kind: 'event'; event: Event; start: Date; end: Date} | {kind: 'task'; task: Task};

export const itemStart = (item: CalendarItem): Date => (item.kind === 'event' ? item.start : item.task.dueDate!);

/** Merges event occurrences with tasks whose due date falls in the range; tasks with no due date are excluded. */
export function itemsInRange(events: Event[], tasks: Task[], rangeStart: Date, rangeEnd: Date): CalendarItem[] {
  const items: CalendarItem[] = [];
  for (const e of events) for (const occ of occurrencesInRange(e, rangeStart, rangeEnd)) items.push({kind: 'event', event: e, start: occ.start, end: occ.end});
  for (const t of tasks) {
    if (t.dueDate && t.dueDate.getTime() >= rangeStart.getTime() && t.dueDate.getTime() < rangeEnd.getTime()) items.push({kind: 'task', task: t});
  }
  return items.sort((a, b) => itemStart(a).getTime() - itemStart(b).getTime());
}

export function groupByDay(items: CalendarItem[]): Map<number, CalendarItem[]> {
  const m = new Map<number, CalendarItem[]>();
  for (const it of items) {
    const k = startOfDay(itemStart(it)).getTime();
    m.set(k, [...(m.get(k) ?? []), it]);
  }
  return m;
}

export const overlaps = (aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean => aStart.getTime() < bEnd.getTime() && aEnd.getTime() > bStart.getTime();

/** Ids of events that overlap another event among the given items, same-day only (tasks have no duration, so excluded). */
export function conflictingEventIds(items: CalendarItem[]): Set<string> {
  const eventItems = items.filter((it): it is Extract<CalendarItem, {kind: 'event'}> => it.kind === 'event');
  const out = new Set<string>();
  for (let i = 0; i < eventItems.length; i++) {
    for (let j = i + 1; j < eventItems.length; j++) {
      const a = eventItems[i];
      const b = eventItems[j];
      if (a.event.id === b.event.id) continue;
      if (overlaps(a.start, a.end, b.start, b.end)) {
        out.add(a.event.id);
        out.add(b.event.id);
      }
    }
  }
  return out;
}
