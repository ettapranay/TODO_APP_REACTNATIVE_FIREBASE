import {categoriesRepository, checklistsRepository, foldersRepository} from '../../repositories';
import {notesRepository} from '../../repositories';
import {tasksRepository} from '../../repositories';
import type {Category, CategoryInput, Folder, FolderInput} from '../../models/organization';

export type OrgKind = 'folder' | 'category';

// Folders and categories share the same shape (name + colour) and the same safe-delete policy.
export const foldersService = {
  list: async () => (await foldersRepository.listAll()).items,
  get: (id: string) => foldersRepository.get(id),
  create: (input: FolderInput) => foldersRepository.create(input),
  update: (f: Pick<Folder, 'id' | 'version'>, patch: FolderInput) => foldersRepository.update(f.id, patch, f.version),
  /** Items inside are kept (moved to "no folder"); returns how many were moved. */
  remove: (f: Folder) => foldersRepository.deleteSafely(f),

  // contents
  notes: (id: string, cursor?: unknown) => notesRepository.listInFolder(id, {cursor}),
  tasks: (id: string, cursor?: unknown) => tasksRepository.listInFolder(id, {cursor}),
  checklists: (id: string, cursor?: unknown) => checklistsRepository.listInFolder(id, {cursor}),
};

export const categoriesService = {
  list: async () => (await categoriesRepository.listAll()).items,
  get: (id: string) => categoriesRepository.get(id),
  create: (input: CategoryInput) => categoriesRepository.create(input),
  update: (c: Pick<Category, 'id' | 'version'>, patch: CategoryInput) => categoriesRepository.update(c.id, patch, c.version),
  remove: (c: Category) => categoriesRepository.deleteSafely(c),

  notes: (id: string, cursor?: unknown) => notesRepository.listInCategory(id, {cursor}),
  tasks: (id: string, cursor?: unknown) => tasksRepository.listInCategory(id, {cursor}),
};

/** Looks a folder/category up in an already-loaded list; a dangling reference (deleted folder) is treated as "none". */
export const nameOf = (list: {id: string; name: string}[], id: string | null): string | null => (id ? list.find(x => x.id === id)?.name ?? null : null);
