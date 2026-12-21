import AsyncStorage from '@react-native-async-storage/async-storage';
import notifee, {AndroidImportance, AuthorizationStatus, TriggerType, type TimestampTrigger} from '@notifee/react-native';
import {onDataChanged} from '../repositories/dataVersion';
import {eventsRepository, tasksRepository} from '../repositories';
import {EVENT_PREFIX, SNOOZE_MINUTES, SNOOZE_PREFIX, TASK_PREFIX, openTaskIdsOf, planEventReminders, planReminders, reconcile, type PlannedReminder} from './plan';

export const CHANNEL_ID = 'task-reminders';
const ASKED_KEY = 'reminders.permissionAsked';

export type PermissionState = 'granted' | 'denied' | 'unknown';

const fmtDue = (d: Date) => d.toLocaleString(undefined, {weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit'});

async function ensureChannel() {
  await notifee.createChannel({id: CHANNEL_ID, name: 'Task reminders', importance: AndroidImportance.HIGH, vibration: true, sound: 'default', description: 'Reminders for your tasks'});
}

export async function permissionState(): Promise<PermissionState> {
  try {
    const s = await notifee.getNotificationSettings();
    return s.authorizationStatus === AuthorizationStatus.AUTHORIZED ? 'granted' : s.authorizationStatus === AuthorizationStatus.DENIED ? 'denied' : 'unknown';
  } catch {
    return 'unknown';
  }
}

/** Asks for the Android 13+ notification permission (a no-op that returns "granted" on older versions). */
export async function requestPermission(): Promise<PermissionState> {
  await ensureChannel();
  const s = await notifee.requestPermission();
  return s.authorizationStatus === AuthorizationStatus.AUTHORIZED ? 'granted' : 'denied';
}

/** Asks once if the user was never asked; afterwards re-plans alarms so reminders created earlier start working. */
export async function ensureReminderPermission(): Promise<PermissionState> {
  let s = await permissionState();
  // Android reports "denied" both for "never asked" and "refused", so remember that we asked: ask once, never nag on every save.
  if (s !== 'granted' && !(await AsyncStorage.getItem(ASKED_KEY).catch(() => null))) {
    await AsyncStorage.setItem(ASKED_KEY, '1').catch(() => {});
    s = await requestPermission();
  }
  if (s === 'granted') void syncReminders().catch(() => {});
  return s;
}

const TASK_ACTIONS = [
  {title: 'Mark done', pressAction: {id: 'done'}},
  {title: `Snooze ${SNOOZE_MINUTES} min`, pressAction: {id: 'snooze'}},
];

async function show(at: number, id: string, title: string, body: string, data: Record<string, string>, actions: {title: string; pressAction: {id: string}}[] = []) {
  const trigger: TimestampTrigger = {type: TriggerType.TIMESTAMP, timestamp: at, alarmManager: {allowWhileIdle: true}};
  await notifee.createTriggerNotification(
    {
      id,
      title,
      body,
      data,
      android: {
        channelId: CHANNEL_ID,
        smallIcon: 'ic_stat_notification',
        pressAction: {id: 'default', launchActivity: 'default'},
        actions,
        showTimestamp: true,
        timestamp: at,
      },
    },
    trigger,
  );
}

const scheduleTask = (r: PlannedReminder) => show(r.at, r.id, r.title, r.body, {taskId: r.taskId, sig: r.sig}, TASK_ACTIONS);
// Events have no "done"/snooze concept (and no snooze support, documented cut): a plain tap-to-open notification.
const scheduleEvent = (r: PlannedReminder) => show(r.at, r.id, r.title, r.body, {eventId: r.taskId, sig: r.sig});

let running: Promise<void> | null = null;
let again = false;

/**
 * Makes the alarms match the tasks in the local database: schedules new / changed reminders, cancels those of tasks that were
 * completed, deleted or lost their reminder. Safe to call at any time and as often as you like (calls are coalesced).
 */
export function syncReminders(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        again = false;
        await runOnce();
      } while (again);
    } finally {
      running = null;
    }
  })();
  return running;
}

async function runOnce() {
  if ((await permissionState()) !== 'granted') return; // nothing can be shown; try again when the permission is granted
  await ensureChannel();
  const [tasks, events] = await Promise.all([tasksRepository.listEverything(), eventsRepository.listEverything()]);
  const wanted = [...planReminders(tasks, Date.now(), fmtDue), ...planEventReminders(events, Date.now(), fmtDue)];
  const pendingRaw = await notifee.getTriggerNotifications();
  const pending = pendingRaw.map(p => ({id: p.notification.id ?? '', sig: p.notification.data?.sig as string | undefined}));
  const {schedule: toSchedule, cancel} = reconcile(pending, wanted, openTaskIdsOf(tasks));
  if (cancel.length) await notifee.cancelTriggerNotifications(cancel);
  for (const r of toSchedule) await (r.id.startsWith(EVENT_PREFIX) ? scheduleEvent(r) : scheduleTask(r));
}

/** Snooze: a one-off reminder N minutes from now; the task itself is not changed. */
export async function snooze(taskId: string, title: string, minutes = SNOOZE_MINUTES) {
  await ensureChannel();
  await show(Date.now() + minutes * 60_000, SNOOZE_PREFIX + taskId, title, `Snoozed · ${minutes} min`, {taskId});
}

/** Fires a notification in a few seconds, for the "Send test notification" button. */
export async function sendTest(seconds = 5) {
  await ensureChannel();
  await show(Date.now() + seconds * 1000, 'test-notification', 'Test reminder', 'Reminders are working on this phone.', {});
}

export async function exactAlarmsAllowed(): Promise<boolean> {
  try {
    const s = await notifee.getNotificationSettings();
    return s.android.alarm === 1; // AndroidNotificationSetting.ENABLED
  } catch {
    return true;
  }
}

let unsub: (() => void) | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

/** Starts keeping alarms up to date: now, and after every change to the data (debounced). */
export function startReminderScheduling() {
  stopReminderScheduling();
  void syncReminders().catch(() => {});
  unsub = onDataChanged(() => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void syncReminders().catch(() => {}), 1500);
  });
}
export function stopReminderScheduling() {
  unsub?.();
  unsub = null;
  if (timer) clearTimeout(timer);
  timer = null;
}

/** Sign-out: remove every scheduled and shown notification so the next user of this phone never sees them. */
export async function clearAllReminders() {
  stopReminderScheduling();
  try {
    await notifee.cancelAllNotifications();
  } catch {
    // notifications unavailable: nothing to clear
  }
}

export {TASK_PREFIX};
