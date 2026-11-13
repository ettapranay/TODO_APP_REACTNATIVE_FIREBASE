import {useCallback, useEffect, useState} from 'react';
import type {Category, Folder} from '../models/organization';
import {categoriesService, foldersService} from '../services/organization/organizationService';

/** Loads the user's folders and categories (small lists, max 100 each) for pickers and labels. */
export function useOrganization() {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    try {
      const [f, c] = await Promise.all([foldersService.list(), categoriesService.list()]);
      setFolders(f);
      setCategories(c);
    } catch {
      // pickers just show "none" when the lists cannot be loaded; the editors keep working
    } finally {
      setLoaded(true);
    }
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);

  return {folders, categories, loaded, reload};
}
