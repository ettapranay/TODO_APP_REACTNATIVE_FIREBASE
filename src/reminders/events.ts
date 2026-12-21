import notifee, {EventType, type Event} from '@notifee/react-native';
import {getAuth, onAuthStateChanged} from '@react-native-firebase/auth';
import {tasksRepository} from '../repositories';
import {syncRuntime} from '../sync/runtime';
import {EVENT_PREFIX, TASK_PREFIX} from './plan';
import {snooze, syncReminders} from './scheduler';

/** Waits (briefly) for the signed-in user; in a background wake-up the app has not started the auth listener yet. */
async function currentUid(timeoutMs = 6000): Promise<string | null> {
  const auth = getAuth();
  if (auth.currentUser) return auth.currentUser.uid;
  return new Promise(resolve => {
    const t = setTimeout(() => {
      off();
      resolve(null);
    }, timeoutMs);
    const off = onAuthStateChanged(auth, u => {
      clearTimeout(t);
      off();
      resolve(u?.uid ?? null);
    });
  });
}

/** Makes sure the local database is open (the app may have been started only to handle a notification button). */
async function ensureRuntime(): Promise<boolean> {
  const uid = await currentUid();
  if (!uid) return false;
  await syncRuntime.start(uid);
  return true;
}

async function completeTask(taskId: string) {
  if (!(await ensureRuntime())) return;
  const task = await tasksRepository.get(taskId);
  if (!task || task.isCompleted || task.isDeleted) return;
  await tasksRepository.complete(task);
  void syncRuntime.syncNow(); // upload in the background; the change is already saved on the phone
  await syncReminders(); // a recurring task's next reminder
}

/**
 * Handles a tap on a notification or on one of its buttons. `onOpenTask`/`onOpenEvent` are called for a tap while the app is
 * running; when the app was closed, Android starts it and App.tsx reads the initial notification instead. Event reminders have
 * no action buttons (no "done" concept, no snooze - documented cut), so only the plain tap-to-open path applies to them.
 */
export async function handleReminderEvent(event: Event, onOpenTask?: (taskId: string) => void, onOpenEvent?: (eventId: string) => void): Promise<void> {
  const {type, detail} = event;
  const n = detail.notification;
  const eventId = (n?.data?.eventId as string | undefined) ?? (n?.id?.startsWith(EVENT_PREFIX) ? n.id.slice(EVENT_PREFIX.length) : undefined);
  if (eventId) {
    if (type === EventType.PRESS) onOpenEvent?.(eventId);
    return;
  }
  const taskId = (n?.data?.taskId as string | undefined) ?? (n?.id?.startsWith(TASK_PREFIX) ? n.id.slice(TASK_PREFIX.length) : undefined);

  if (type === EventType.ACTION_PRESS && taskId) {
    const action = detail.pressAction?.id;
    try {
      if (action === 'done') await completeTask(taskId);
      else if (action === 'snooze') await snooze(taskId, n?.title ?? 'Task');
    } finally {
      if (n?.id) await notifee.cancelNotification(n.id); // remove the shown notification
    }
    return;
  }
  if (type === EventType.PRESS && taskId) onOpenTask?.(taskId);
}
