import {useCallback, useEffect, useState} from 'react';
import type {Category, Folder} from '../models/organization';
import type {Project} from '../models/project';
import {categoriesService, foldersService} from '../services/organization/organizationService';
import {projectsService} from '../services/projects/projectsService';

/** Loads the user's folders, categories and projects (small lists, max 100 each) for pickers and labels. */
export function useOrganization() {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    try {
      const [f, c, p] = await Promise.all([foldersService.list(), categoriesService.list(), projectsService.list()]);
      setFolders(f);
      setCategories(c);
      setProjects(p);
    } catch {
      // pickers just show "none" when the lists cannot be loaded; the editors keep working
    } finally {
      setLoaded(true);
    }
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);

  return {folders, categories, projects, loaded, reload};
}
