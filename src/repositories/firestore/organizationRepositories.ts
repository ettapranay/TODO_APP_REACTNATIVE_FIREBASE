import {doc, getDoc, orderBy, setDoc, where} from '@react-native-firebase/firestore';
import {Timestamp} from '@react-native-firebase/firestore';
import {firestoreDb} from '../../services/firebase';
import type {PageRequest} from '../../models/common';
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
import {
  categoryCreate,
  categoryUpdate,
  checklistCreate,
  checklistUpdate,
  folderCreate,
  folderUpdate,
  preferencesPayload,
  reminderCreate,
  reminderUpdate,
} from '../payloads';
import {currentUid, env, FirestoreRepo} from './base';

export class FoldersRepository extends FirestoreRepo<Folder, FolderInput> {
  constructor() {
    super('folders', {create: folderCreate, update: folderUpdate}, 'Folder');
  }
  listAll(page?: PageRequest) {
    return this.page([where('isDeleted', '==', false), orderBy('name', 'asc')], page ?? {pageSize: 100});
  }
}

export class CategoriesRepository extends FirestoreRepo<Category, CategoryInput> {
  constructor() {
    super('categories', {create: categoryCreate, update: categoryUpdate}, 'Category');
  }
  listAll(page?: PageRequest) {
    return this.page([where('isDeleted', '==', false), orderBy('name', 'asc')], page ?? {pageSize: 100});
  }
}

export class ChecklistsRepository extends FirestoreRepo<Checklist, ChecklistInput> {
  constructor() {
    super('checklists', {create: checklistCreate, update: checklistUpdate}, 'Checklist');
  }
  listActive(page?: PageRequest) {
    return this.page([where('isDeleted', '==', false), orderBy('updatedAt', 'desc')], page);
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

export const foldersRepository = new FoldersRepository();
export const categoriesRepository = new CategoriesRepository();
export const checklistsRepository = new ChecklistsRepository();
export const remindersRepository = new RemindersRepository();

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
