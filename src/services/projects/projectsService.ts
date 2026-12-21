import {projectsRepository, tasksRepository} from '../../repositories';
import type {Project, ProjectInput} from '../../models/project';

export const projectsService = {
  list: async () => (await projectsRepository.listAll()).items,
  get: (id: string) => projectsRepository.get(id),
  create: (input: ProjectInput) => projectsRepository.create(input),
  update: (p: Pick<Project, 'id' | 'version'>, patch: ProjectInput) => projectsRepository.update(p.id, patch, p.version),
  /** Tasks inside are kept (moved to "no project"); returns how many were moved. */
  remove: (p: Project) => projectsRepository.deleteSafely(p),

  tasks: (id: string) => tasksRepository.listInProject(id),
};
