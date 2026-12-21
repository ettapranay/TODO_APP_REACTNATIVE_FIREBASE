import {orderBy, Timestamp, where, writeBatch} from '@react-native-firebase/firestore';
import {firestoreDb} from '../../services/firebase';
import type {Task, TaskInput, TaskStatus} from '../../models/task';
import {ConflictError, type PageRequest} from '../../models/common';
import {taskCreate, taskUpdate} from '../payloads';
import {planCompletion} from '../../utils/recurrence';
import {env, FirestoreRepo, markDataChanged, NotFoundError} from './base';

const ts = (d: Date) => Timestamp.fromDate(d);

export class TasksRepository extends FirestoreRepo<Task, TaskInput> {
  constructor() {
    super('tasks', {create: taskCreate, update: taskUpdate}, 'Task');
  }

  /** All non-deleted tasks that are still open, soonest due first (tasks without a due date come first). */
  listOpen(page?: PageRequest) {
    return this.page([where('isDeleted', '==', false), where('isCompleted', '==', false), orderBy('dueDate', 'asc')], page);
  }
  /** Open tasks due in [start, end). Used for Today and the Calendar. */
  listDueBetween(start: Date, end: Date, page?: PageRequest) {
    return this.page(
      [where('isDeleted', '==', false), where('isCompleted', '==', false), where('dueDate', '>=', ts(start)), where('dueDate', '<', ts(end)), orderBy('dueDate', 'asc')],
      page,
    );
  }
  /** Open tasks due at or after `start` (Upcoming). */
  listDueFrom(start: Date, page?: PageRequest) {
    return this.page([where('isDeleted', '==', false), where('isCompleted', '==', false), where('dueDate', '>=', ts(start)), orderBy('dueDate', 'asc')], page);
  }
  listOverdue(now: Date, page?: PageRequest) {
    return this.page([where('isDeleted', '==', false), where('isCompleted', '==', false), where('dueDate', '<', ts(now)), orderBy('dueDate', 'asc')], page);
  }
  /** Open tasks with high or urgent priority. */
  listImportant(page?: PageRequest) {
    return this.page(
      [where('isDeleted', '==', false), where('isCompleted', '==', false), where('priority', 'in', ['high', 'urgent']), orderBy('dueDate', 'asc')],
      page,
    );
  }
  listCompleted(page?: PageRequest) {
    return this.page([where('isDeleted', '==', false), where('isCompleted', '==', true), orderBy('completedAt', 'desc')], page);
  }
  listByStatus(status: TaskStatus, page?: PageRequest) {
    return this.page([where('isDeleted', '==', false), where('status', '==', status), orderBy('dueDate', 'asc')], page);
  }
  listTrash(page?: PageRequest) {
    return this.page([where('isDeleted', '==', true), orderBy('deletedAt', 'desc')], page);
  }
  /** Every non-deleted task (open and completed): search corpus. */
  listAllActive(page?: PageRequest) {
    return this.page([where('isDeleted', '==', false), orderBy('updatedAt', 'desc')], page);
  }
  listInFolder(folderId: string, page?: PageRequest) {
    return this.page([where('folderId', '==', folderId), where('isDeleted', '==', false), orderBy('updatedAt', 'desc')], page);
  }
  listInCategory(categoryId: string, page?: PageRequest) {
    return this.page([where('categoryId', '==', categoryId), where('isDeleted', '==', false), orderBy('updatedAt', 'desc')], page);
  }
  listInProject(projectId: string, page?: PageRequest) {
    return this.page([where('projectId', '==', projectId), where('isDeleted', '==', false), orderBy('updatedAt', 'desc')], page);
  }

  /**
   * Completes a task. For a recurring task the completion and the creation of the next occurrence happen in ONE atomic
   * batch: either both are written or neither. The next occurrence has a deterministic id and the completion must match
   * the task's current version, so a double tap, a retry or a second device completing the same task cannot create a
   * duplicate: the second batch fails and surfaces as a ConflictError.
   * Returns the id of the next occurrence, if one was created.
   */
  async complete(task: Task, now: Date = new Date()): Promise<string | null> {
    const plan = planCompletion(task, now);
    const batch = writeBatch(firestoreDb());
    batch.update(this.ref(task.id), taskUpdate({status: 'completed'}, task.version, env));
    if (plan.next && plan.nextId) batch.set(this.ref(plan.nextId), taskCreate(plan.next, env));
    try {
      await batch.commit();
      markDataChanged();
    } catch (e) {
      const code = (e as {code?: string}).code;
      if (code === 'firestore/permission-denied' || code === 'firestore/not-found') {
        const current = await this.get(task.id).catch(() => undefined);
        if (current === null) throw new NotFoundError('Task');
        if (current && current.version !== task.version) throw new ConflictError();
      }
      throw e;
    }
    return plan.nextId;
  }

  /** Marks a completed task as pending again. (Does not remove an already-created next occurrence.) */
  reopen(task: Task) {
    return this.update(task.id, {status: 'pending'}, task.version);
  }
}

export const tasksRepository = new TasksRepository();
