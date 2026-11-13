import {checklistsRepository, tasksRepository} from '../../repositories';
import type {Checklist, ChecklistInput} from '../../models/organization';
import type {PageRequest} from '../../models/common';
import {toSubtasks} from '../../utils/checklist';

export const checklistsService = {
  listActive: (page?: PageRequest) => checklistsRepository.listActive(page),
  get: (id: string) => checklistsRepository.get(id),
  create: (input: ChecklistInput) => checklistsRepository.create(input),
  update: (id: string, patch: ChecklistInput, expectedVersion: number) => checklistsRepository.update(id, patch, expectedVersion),
  moveToTrash: (c: Checklist) => checklistsRepository.softDelete(c.id, c.version),
  restore: (c: Checklist) => checklistsRepository.restore(c.id, c.version),

  duplicate: (c: Checklist) =>
    checklistsRepository.create({
      title: c.title ? `${c.title} (copy)` : '',
      description: c.description,
      items: c.items.map(i => ({...i, done: false})),
      moveCompleted: c.moveCompleted,
      folderId: c.folderId,
    }),

  /**
   * Converts a checklist into ONE task: checklist title/description become the task's, items become its subtasks
   * (completed state kept). The checklist is left untouched. Returns the new task id.
   */
  convertToTask(c: Pick<Checklist, 'title' | 'description' | 'items' | 'folderId'>) {
    return tasksRepository.create({
      title: c.title.trim() || 'Untitled checklist',
      description: c.description,
      subtasks: toSubtasks(c.items),
      folderId: c.folderId,
    });
  },
};
