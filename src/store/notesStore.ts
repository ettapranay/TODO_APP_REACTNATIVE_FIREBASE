import {create} from 'zustand';
import {notesService} from '../services/notes/notesService';
import type {Note} from '../models/note';
import type {SortField} from '../models/common';
import {friendlyError} from '../utils/firebaseErrors';

type NotesState = {
  sort: SortField;
  pinned: Note[];
  items: Note[]; // non-pinned active notes, in `sort` order
  cursor: unknown | null;
  loaded: boolean;
  refreshing: boolean;
  loadingMore: boolean;
  error: string;
  setSort: (s: SortField) => Promise<void>;
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
  reset: () => void;
};

const initial = {pinned: [], items: [], cursor: null, loaded: false, refreshing: false, loadingMore: false, error: ''};

export const useNotesStore = create<NotesState>((set, get) => ({
  sort: 'updatedAt',
  ...initial,

  setSort: async sort => {
    set({sort});
    await get().refresh();
  },

  refresh: async () => {
    if (get().refreshing) return;
    set({refreshing: true, error: ''});
    try {
      const [pinned, page] = await Promise.all([notesService.listPinned(), notesService.listActive(get().sort)]);
      const pinnedIds = new Set(pinned.items.map(n => n.id));
      set({pinned: pinned.items, items: page.items.filter(n => !pinnedIds.has(n.id)), cursor: page.cursor, loaded: true});
    } catch (e) {
      set({error: friendlyError(e), loaded: true});
    } finally {
      set({refreshing: false});
    }
  },

  loadMore: async () => {
    const {cursor, loadingMore, sort, pinned} = get();
    if (!cursor || loadingMore) return;
    set({loadingMore: true});
    try {
      const page = await notesService.listActive(sort, {cursor});
      const pinnedIds = new Set(pinned.map(n => n.id));
      set(s => ({items: [...s.items, ...page.items.filter(n => !pinnedIds.has(n.id))], cursor: page.cursor}));
    } catch (e) {
      set({error: friendlyError(e)});
    } finally {
      set({loadingMore: false});
    }
  },

  reset: () => set({...initial}),
}));
