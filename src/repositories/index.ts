// The app talks to LOCAL-FIRST repositories (SQLite + sync queue). They keep the same method names as the Firestore repositories,
// which remain available as `remote*` (used by the sync tests/dev tools and for data that is not synced: preferences, reminders).
import {syncRuntime} from '../sync/runtime';
import type {LocalCategoriesRepository, LocalChecklistsRepository, LocalFoldersRepository, LocalNotesRepository, LocalTasksRepository} from './local/localRepos';

/** A stand-in that forwards every call to the repository of the currently signed-in user's database. */
function lazy<T extends object>(get: () => T): T {
  return new Proxy({} as T, {
    get: (_target, prop) => {
      const real = get() as Record<string | symbol, unknown>;
      const v = real[prop];
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(real) : v;
    },
  });
}

export const notesRepository = lazy<LocalNotesRepository>(() => syncRuntime.repos().notes);
export const tasksRepository = lazy<LocalTasksRepository>(() => syncRuntime.repos().tasks);
export const checklistsRepository = lazy<LocalChecklistsRepository>(() => syncRuntime.repos().checklists);
export const foldersRepository = lazy<LocalFoldersRepository>(() => syncRuntime.repos().folders);
export const categoriesRepository = lazy<LocalCategoriesRepository>(() => syncRuntime.repos().categories);

export {NotFoundError} from '../models/common';
export {notesRepository as remoteNotesRepository} from './firestore/notesRepository';
export {tasksRepository as remoteTasksRepository} from './firestore/tasksRepository';
export {
  foldersRepository as remoteFoldersRepository,
  categoriesRepository as remoteCategoriesRepository,
  checklistsRepository as remoteChecklistsRepository,
  remindersRepository,
  preferencesRepository,
} from './firestore/organizationRepositories';
