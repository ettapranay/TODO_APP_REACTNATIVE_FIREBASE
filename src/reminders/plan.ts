// Pure planning of task and event reminders (no native code, fully unit-tested). The scheduler turns the result into Android alarms.
import type {Event} from '../models/event';
import type {Task} from '../models/task';

export const MAX_SCHEDULED = 60; // Android limits alarms per app; the soonest ones are enough, the rest are planned later
export const SNOOZE_MINUTES = 10;
export const TASK_PREFIX = 'task-';
export const EVENT_PREFIX = 'event-';
export const SNOOZE_PREFIX = 'snooze-';

export interface PlannedReminder {
  id: string; // notification id, `task-<taskId>` or `event-<eventId>`
  taskId: string; // the task or event id (field name kept for the existing task-reminder data payload)
  at: number; // epoch ms
  title: string;
  body: string;
  sig: string; // changes whenever anything shown or scheduled changes
}

export interface PendingTrigger {
  id: string;
  sig?: string;
}

const isOpen = (t: Pick<Task, 'isDeleted' | 'isCompleted' | 'status'>) => !t.isDeleted && !t.isCompleted && t.status !== 'completed' && t.status !== 'cancelled';

const PRIORITY_LABEL: Record<string, string> = {urgent: 'Urgent', high: 'High priority'};

export function reminderBody(t: Pick<Task, 'dueDate' | 'description' | 'priority'>, fmt: (d: Date) => string): string {
  const parts: string[] = [];
  if (t.dueDate) parts.push(`Due ${fmt(t.dueDate)}`);
  if (PRIORITY_LABEL[t.priority]) parts.push(PRIORITY_LABEL[t.priority]);
  const desc = (t.description ?? '').trim().replace(/\s+/g, ' ');
  if (!parts.length && desc) return desc.length > 120 ? `${desc.slice(0, 117)}…` : desc;
  return parts.join(' · ') || 'Task reminder';
}

/** Reminders that should exist right now: open tasks with a future reminder time, soonest first, at most `max`. */
export function planReminders(
  tasks: Task[],
  now: number,
  fmt: (d: Date) => string = d => d.toLocaleString(),
  max = MAX_SCHEDULED,
): PlannedReminder[] {
  return tasks
    .filter(t => isOpen(t) && t.reminderAt && t.reminderAt.getTime() > now + 1000)
    .sort((a, b) => a.reminderAt!.getTime() - b.reminderAt!.getTime() || a.id.localeCompare(b.id))
    .slice(0, max)
    .map(t => {
      const at = t.reminderAt!.getTime();
      const title = t.title.trim() || 'Task';
      const body = reminderBody(t, fmt);
      return {id: TASK_PREFIX + t.id, taskId: t.id, at, title, body, sig: `${at}|${title}|${body}`};
    });
}

/**
 * Reminders for events: each event's own `reminderAt`, relative to its first occurrence only - a recurring series does not
 * get a reminder re-planned for every future occurrence (no per-occurrence state is stored, see src/utils/events.ts).
 */
export function planEventReminders(
  events: Event[],
  now: number,
  fmt: (d: Date) => string = d => d.toLocaleString(),
  max = MAX_SCHEDULED,
): PlannedReminder[] {
  return events
    .filter(e => !e.isDeleted && e.reminderAt && e.reminderAt.getTime() > now + 1000)
    .sort((a, b) => a.reminderAt!.getTime() - b.reminderAt!.getTime() || a.id.localeCompare(b.id))
    .slice(0, max)
    .map(e => {
      const at = e.reminderAt!.getTime();
      const title = e.title.trim() || 'Event';
      const parts = [`Starts ${fmt(e.startAt)}`, ...(e.location.trim() ? [e.location.trim()] : [])];
      const body = parts.join(' · ');
      return {id: EVENT_PREFIX + e.id, taskId: e.id, at, title, body, sig: `${at}|${title}|${body}`};
    });
}

/**
 * Compares what is scheduled with what should be: schedule the missing / changed ones, cancel those that no longer apply.
 * A snooze (`snooze-<taskId>`) is kept while its task is still open and removed when the task is completed, deleted or gone.
 * Reminders beyond the cap are neither scheduled nor cancelled here: they simply are not planned yet.
 */
export function reconcile(pending: PendingTrigger[], wanted: PlannedReminder[], openTaskIds: Set<string>): {schedule: PlannedReminder[]; cancel: string[]} {
  const bySig = new Map(pending.map(p => [p.id, p.sig]));
  const wantedIds = new Set(wanted.map(w => w.id));
  const schedule = wanted.filter(w => bySig.get(w.id) !== w.sig);
  const cancel: string[] = [];
  for (const p of pending) {
    if (p.id.startsWith(TASK_PREFIX) || p.id.startsWith(EVENT_PREFIX)) {
      if (!wantedIds.has(p.id)) cancel.push(p.id);
    } else if (p.id.startsWith(SNOOZE_PREFIX)) {
      if (!openTaskIds.has(p.id.slice(SNOOZE_PREFIX.length))) cancel.push(p.id);
    }
  }
  return {schedule, cancel};
}

export const openTaskIdsOf = (tasks: Task[]) => new Set(tasks.filter(isOpen).map(t => t.id));
