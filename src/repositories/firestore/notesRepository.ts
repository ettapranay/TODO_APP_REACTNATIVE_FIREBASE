import {orderBy, where} from '@react-native-firebase/firestore';
import type {Note, NoteInput} from '../../models/note';
import type {PageRequest, SortDirection, SortField} from '../../models/common';
import {noteCreate, noteUpdate} from '../payloads';
import {FirestoreRepo} from './base';

const DEFAULT_DIR: Record<SortField, SortDirection> = {updatedAt: 'desc', createdAt: 'desc', title: 'asc'};

export class NotesRepository extends FirestoreRepo<Note, NoteInput> {
  constructor() {
    super('notes', {create: noteCreate, update: noteUpdate}, 'Note');
  }

  /** Active notes (not archived, not in trash). Each sort field has a matching composite index. */
  listActive(sort: SortField = 'updatedAt', page?: PageRequest, direction: SortDirection = DEFAULT_DIR[sort]) {
    return this.page([where('isDeleted', '==', false), where('isArchived', '==', false), orderBy(sort, direction)], page);
  }
  listPinned(page?: PageRequest) {
    return this.page(
      [where('isDeleted', '==', false), where('isArchived', '==', false), where('isPinned', '==', true), orderBy('updatedAt', 'desc')],
      page,
    );
  }
  listArchived(page?: PageRequest) {
    return this.page([where('isDeleted', '==', false), where('isArchived', '==', true), orderBy('updatedAt', 'desc')], page);
  }
  listTrash(page?: PageRequest) {
    return this.page([where('isDeleted', '==', true), orderBy('deletedAt', 'desc')], page);
  }
  /** Every non-deleted note including archived ones: search corpus. */
  listAllActive(page?: PageRequest) {
    return this.page([where('isDeleted', '==', false), orderBy('updatedAt', 'desc')], page);
  }
  /** All non-deleted notes in a folder / category (archived included). */
  listInFolder(folderId: string, page?: PageRequest) {
    return this.page([where('folderId', '==', folderId), where('isDeleted', '==', false), orderBy('updatedAt', 'desc')], page);
  }
  listInCategory(categoryId: string, page?: PageRequest) {
    return this.page([where('categoryId', '==', categoryId), where('isDeleted', '==', false), orderBy('updatedAt', 'desc')], page);
  }
  listByFolder(folderId: string, page?: PageRequest) {
    return this.page(
      [where('folderId', '==', folderId), where('isDeleted', '==', false), where('isArchived', '==', false), orderBy('updatedAt', 'desc')],
      page,
    );
  }
}

export const notesRepository = new NotesRepository();
