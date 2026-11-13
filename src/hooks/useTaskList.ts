import {useCallback, useEffect, useRef, useState} from 'react';
import type {Task} from '../models/task';
import {tasksService} from '../services/tasks/tasksService';
import {friendlyError} from '../utils/firebaseErrors';
import type {TaskView} from '../utils/taskViews';

/** Paginated list of tasks for one view. `refresh` re-reads page one (with a fresh "now"). */
export function useTaskList(view: TaskView) {
  const [items, setItems] = useState<Task[]>([]);
  const [cursor, setCursor] = useState<unknown | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => new Date());
  const busy = useRef(false);
  const seq = useRef(0); // ignore answers that belong to a view the user has already left

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    const mine = ++seq.current;
    const n = new Date();
    setRefreshing(true);
    setError('');
    try {
      const p = await tasksService.list(view, n);
      if (mine !== seq.current) return;
      setItems(p.items);
      setCursor(p.cursor);
      setNow(n);
    } catch (e) {
      if (mine === seq.current) setError(friendlyError(e));
    } finally {
      if (mine === seq.current) {
        setLoaded(true);
        setRefreshing(false);
      }
      busy.current = false;
    }
  }, [view]);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    const mine = seq.current;
    try {
      const p = await tasksService.list(view, now, {cursor});
      if (mine !== seq.current) return;
      setItems(prev => [...prev, ...p.items]);
      setCursor(p.cursor);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoadingMore(false);
    }
  }, [view, cursor, loadingMore, now]);

  useEffect(() => {
    seq.current++;
    busy.current = false;
    setItems([]);
    setCursor(null);
    setLoaded(false);
  }, [view]);

  return {items, loaded, refreshing, loadingMore, error, now, refresh, loadMore};
}
