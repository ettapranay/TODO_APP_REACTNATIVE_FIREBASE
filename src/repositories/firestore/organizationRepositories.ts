import {doc, getDoc, orderBy, setDoc, where, writeBatch, type WriteBatch} from '@react-native-firebase/firestore';
import {Timestamp} from '@react-native-firebase/firestore';
import {firestoreDb} from '../../services/firebase';
import {ConflictError, type PageRequest} from '../../models/common';
import {notesRepository} from './notesRepository';
import {tasksRepository} from './tasksRepository';
import {
  DEFAULT_PREFERENCES,
  type Category,
  type CategoryInput,
  type Checklist,
  type ChecklistInput,
  type Folder,
  type FolderInput,
  type Preferences,
  type Reminder,
  type ReminderInput,
} from '../../models/organization';
import type {Habit, HabitInput} from '../../models/habit';
import type {Goal, GoalInput} from '../../models/goal';
import type {Project, ProjectInput} from '../../models/project';
import type {Event, EventInput} from '../../models/event';
import {
  categoryCreate,
  categoryUpdate,
  checklistCreate,
  checklistUpdate,
  eventCreate,
  eventUpdate,
  folderCreate,
  folderUpdate,
  goalCreate,
  goalUpdate,
  habitCreate,
  habitUpdate,
  preferencesPayload,
  projectCreate,
  projectUpdate,
  reminderCreate,
  reminderUpdate,
} from '../payloads';
import {currentUid, env, FirestoreRepo, markDataChanged} from './base';

const BATCH_LIMIT = 400; // Firestore allows 500 operations per batch

/**
 * Safe deletion policy for folders and categories: NOTHING inside is deleted. Every note / task / checklist that points at the
 * folder (or category) is first detached (field set to null, version bumped) in batches; only then is the folder itself moved to
 * the trash. If an item changed on another device meanwhile, the batch is refused (ConflictError) and the folder is NOT deleted,
 * so a retry can never lose or orphan data. Items that are already in the trash keep their (now dangling) reference; the UI
 * treats a missing folder as "no folder".
 */
async function detachAll(field: 'folderId' | 'categoryId' | 'projectId', id: string): Promise<number> {
  const patch = {[field]: null} as {folderId?: null; categoryId?: null; projectId?: null};
  if (field === 'projectId') {
    const tasks = await FirestoreRepo.collectAll(cursor => tasksRepository.listInProject(id, {pageSize: 100, cursor}));
    const ops: ((b: WriteBatch) => void)[] = tasks.map(t => (b: WriteBatch) => tasksRepository.queueUpdate(b, t.id, patch, t.version));
    for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
      const batch = writeBatch(firestoreDb());
      ops.slice(i, i + BATCH_LIMIT).forEach(op => op(batch));
      try {
        await batch.commit();
      } catch (e) {
        const code = (e as {code?: string}).code;
        if (code === 'firestore/permission-denied' || code === 'firestore/not-found') {
          throw new ConflictError('Some items changed while the project was being removed. Nothing was deleted - please try again.');
        }
        throw e;
      }
    }
    markDataChanged();
    return ops.length;
  }
  const [notes, tasks, lists] = await Promise.all([
    FirestoreRepo.collectAll(cursor => (field === 'folderId' ? notesRepository.listInFolder(id, {pageSize: 100, cursor}) : notesRepository.listInCategory(id, {pageSize: 100, cursor}))),
    FirestoreRepo.collectAll(cursor => (field === 'folderId' ? tasksRepository.listInFolder(id, {pageSize: 100, cursor}) : tasksRepository.listInCategory(id, {pageSize: 100, cursor}))),
    field === 'folderId' ? FirestoreRepo.collectAll(cursor => checklistsRepository.listInFolder(id, {pageSize: 100, cursor})) : Promise.resolve([] as Checklist[]),
  ]);
  const ops: ((b: WriteBatch) => void)[] = [
    ...notes.map(n => (b: WriteBatch) => notesRepository.queueUpdate(b, n.id, patch, n.version)),
    ...tasks.map(t => (b: WriteBatch) => tasksRepository.queueUpdate(b, t.id, patch, t.version)),
    ...lists.map(c => (b: WriteBatch) => checklistsRepository.queueUpdate(b, c.id, patch, c.version)),
  ];
  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const batch = writeBatch(firestoreDb());
    ops.slice(i, i + BATCH_LIMIT).forEach(op => op(batch));
    try {
      await batch.commit();
    } catch (e) {
      const code = (e as {code?: string}).code;
      if (code === 'firestore/permission-denied' || code === 'firestore/not-found') {
        throw new ConflictError('Some items changed while the folder was being removed. Nothing was deleted - please try again.');
      }
      throw e;
    }
  }
  markDataChanged();
  return ops.length;
}

export class FoldersRepository extends FirestoreRepo<Folder, FolderInput> {
  constructor() {
    super('folders', {create: folderCreate, update: folderUpdate}, 'Folder');
  }
  listAll(page?: PageRequest) {
    return this.page([where('isDeleted', '==', false), orderBy('name', 'asc')], page ?? {pageSize: 100});
  }
  /** Detaches every item from the folder, then trashes the folder. Returns how many items were moved to "no folder". */
  async deleteSafely(folder: Folder): Promise<number> {
    const moved = await detachAll('folderId', folder.id);
    await this.softDelete(folder.id, folder.version);
    return moved;
  }
}

export class CategoriesRepository extends FirestoreRepo<Category, CategoryInput> {
  constructor() {
    super('categories', {create: categoryCreate, update: categoryUpdate}, 'Category');
  }
  listAll(page?: PageRequest) {
    return this.page([where('isDeleted', '==', false), orderBy('name', 'asc')], page ?? {pageSize: 100});
  }
  async deleteSafely(category: Category): Promise<number> {
    const moved = await detachAll('categoryId', category.id);
    await this.softDelete(category.id, category.version);
    return moved;
  }
}

export class ChecklistsRepository extends FirestoreRepo<Checklist, ChecklistInput> {
  constructor() {
    super('checklists', {create: checklistCreate, update: checklistUpdate}, 'Checklist');
  }
  listActive(page?: PageRequest) {
    return this.page([where('isDeleted', '==', false), orderBy('updatedAt', 'desc')], page);
  }
  listInFolder(folderId: string, page?: PageRequest) {
    return this.page([where('folderId', '==', folderId), where('isDeleted', '==', false), orderBy('updatedAt', 'desc')], page);
  }
}

export class RemindersRepository extends FirestoreRepo<Reminder, ReminderInput> {
  constructor() {
    super('reminders', {create: reminderCreate, update: reminderUpdate}, 'Reminder');
  }
  /** Active reminders that are due at or before `now` (ignores snoozed ones). */
  listDue(now: Date, page?: PageRequest) {
    return this.page([where('isDeleted', '==', false), where('isActive', '==', true), where('remindAt', '<=', Timestamp.fromDate(now)), orderBy('remindAt', 'asc')], page);
  }
  listForTarget(targetType: 'task' | 'note', targetId: string) {
    return this.page([where('targetType', '==', targetType), where('targetId', '==', targetId), where('isDeleted', '==', false)], {pageSize: 20});
  }
}

export class HabitsRepository extends FirestoreRepo<Habit, HabitInput> {
  constructor() {
    super('habits', {create: habitCreate, update: habitUpdate}, 'Habit');
  }
  listActive(page?: PageRequest) {
    return this.page([where('isDeleted', '==', false), where('isArchived', '==', false), orderBy('updatedAt', 'desc')], page);
  }
  listArchived(page?: PageRequest) {
    return this.page([where('isDeleted', '==', false), where('isArchived', '==', true), orderBy('updatedAt', 'desc')], page);
  }
}

export class GoalsRepository extends FirestoreRepo<Goal, GoalInput> {
  constructor() {
    super('goals', {create: goalCreate, update: goalUpdate}, 'Goal');
  }
  listActive(page?: PageRequest) {
    return this.page([where('isDeleted', '==', false), orderBy('updatedAt', 'desc')], page);
  }
}

export class ProjectsRepository extends FirestoreRepo<Project, ProjectInput> {
  constructor() {
    super('projects', {create: projectCreate, update: projectUpdate}, 'Project');
  }
  listAll(page?: PageRequest) {
    return this.page([where('isDeleted', '==', false), orderBy('name', 'asc')], page ?? {pageSize: 100});
  }
  /** Detaches every task from the project, then trashes the project. Returns how many tasks were moved to "no project". */
  async deleteSafely(project: Project): Promise<number> {
    const moved = await detachAll('projectId', project.id);
    await this.softDelete(project.id, project.version);
    return moved;
  }
}

export class EventsRepository extends FirestoreRepo<Event, EventInput> {
  constructor() {
    super('events', {create: eventCreate, update: eventUpdate}, 'Event');
  }
  listAll(page?: PageRequest) {
    return this.page([where('isDeleted', '==', false), orderBy('updatedAt', 'desc')], page ?? {pageSize: 500});
  }
}

export const foldersRepository = new FoldersRepository();
export const categoriesRepository = new CategoriesRepository();
export const checklistsRepository = new ChecklistsRepository();
export const remindersRepository = new RemindersRepository();
export const habitsRepository = new HabitsRepository();
export const goalsRepository = new GoalsRepository();
export const projectsRepository = new ProjectsRepository();
export const eventsRepository = new EventsRepository();

/** users/{uid}/settings/preferences */
export const preferencesRepository = {
  async get(): Promise<Preferences> {
    const snap = await getDoc(doc(firestoreDb(), 'users', currentUid(), 'settings', 'preferences'));
    return {...DEFAULT_PREFERENCES, ...(snap.exists() ? (snap.data() as Partial<Preferences>) : {})};
  },
  async save(patch: Partial<Preferences>): Promise<void> {
    await setDoc(doc(firestoreDb(), 'users', currentUid(), 'settings', 'preferences'), preferencesPayload(patch, env), {merge: true});
  },
};
