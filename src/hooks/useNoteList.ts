import {useCallback, useEffect, useRef, useState} from 'react';
import type {Note} from '../models/note';
import {notesService} from '../services/notes/notesService';
import {useNotesStore} from '../store/notesStore';
import {friendlyError} from '../utils/firebaseErrors';

export type NoteView = 'all' | 'archive' | 'trash';

export interface NoteListState {
  pinned: Note[];
  items: Note[];
  loaded: boolean;
  refreshing: boolean;
  loadingMore: boolean;
  error: string;
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
}

/** 'all' uses the shared store (also feeds the dashboard); archive / trash keep their own paginated state. */
export function useNoteList(view: NoteView): NoteListState {
  const store = useNotesStore();
  const [items, setItems] = useState<Note[]>([]);
  const [cursor, setCursor] = useState<unknown | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);

  const fetchPage = useCallback((c?: unknown) => (view === 'trash' ? notesService.listTrash({cursor: c}) : notesService.listArchived({cursor: c})), [view]);

  const refresh = useCallback(async () => {
    if (view === 'all' || busy.current) return;
    busy.current = true;
    setRefreshing(true);
    setError('');
    try {
      const p = await fetchPage();
      setItems(p.items);
      setCursor(p.cursor);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoaded(true);
      setRefreshing(false);
      busy.current = false;
    }
  }, [view, fetchPage]);

  const loadMore = useCallback(async () => {
    if (view === 'all' || !cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const p = await fetchPage(cursor);
      setItems(prev => [...prev, ...p.items]);
      setCursor(p.cursor);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoadingMore(false);
    }
  }, [view, cursor, loadingMore, fetchPage]);

  useEffect(() => {
    setItems([]);
    setCursor(null);
    setLoaded(false);
  }, [view]);

  if (view === 'all') {
    return {pinned: store.pinned, items: store.items, loaded: store.loaded, refreshing: store.refreshing, loadingMore: store.loadingMore, error: store.error, refresh: store.refresh, loadMore: store.loadMore};
  }
  return {pinned: [], items, loaded, refreshing, loadingMore, error, refresh, loadMore};
}
