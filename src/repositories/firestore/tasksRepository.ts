import {orderBy, where} from '@react-native-firebase/firestore';
import {Timestamp} from '@react-native-firebase/firestore';
import type {Task, TaskInput, TaskStatus} from '../../models/task';
import type {PageRequest} from '../../models/common';
import {taskCreate, taskUpdate} from '../payloads';
import {FirestoreRepo} from './base';

const ts = (d: Date) => Timestamp.fromDate(d);

export class TasksRepository extends FirestoreRepo<Task, TaskInput> {
  constructor() {
    super('tasks', {create: taskCreate, update: taskUpdate}, 'Task');
  }

  /** All non-deleted tasks that are still open, soonest due first. */
  listOpen(page?: PageRequest) {
    return this.page([where('isDeleted', '==', false), where('isCompleted', '==', false), orderBy('dueDate', 'asc')], page);
  }
  /** Open tasks due in [start, end). Used for Today / Upcoming / Calendar. */
  listDueBetween(start: Date, end: Date, page?: PageRequest) {
    return this.page(
      [
        where('isDeleted', '==', false),
        where('isCompleted', '==', false),
        where('dueDate', '>=', ts(start)),
        where('dueDate', '<', ts(end)),
        orderBy('dueDate', 'asc'),
      ],
      page,
    );
  }
  listOverdue(now: Date, page?: PageRequest) {
    return this.page(
      [where('isDeleted', '==', false), where('isCompleted', '==', false), where('dueDate', '<', ts(now)), orderBy('dueDate', 'asc')],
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
}

export const tasksRepository = new TasksRepository();
