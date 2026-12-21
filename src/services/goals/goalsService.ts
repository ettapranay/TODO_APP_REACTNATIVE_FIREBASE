import {goalsRepository} from '../../repositories';
import type {Goal, GoalInput, GoalStatus} from '../../models/goal';
import type {PageRequest} from '../../models/common';

export const goalsService = {
  listActive: (page?: PageRequest) => goalsRepository.listActive(page),
  listByStatus: (status: GoalStatus, page?: PageRequest) => goalsRepository.listByStatus(status, page),
  get: (id: string) => goalsRepository.get(id),
  create: (input: GoalInput) => goalsRepository.create(input),
  update: (id: string, patch: GoalInput, expectedVersion: number) => goalsRepository.update(id, patch, expectedVersion),
  setStatus: (g: Goal, status: GoalStatus) => goalsRepository.update(g.id, {status}, g.version),
  linkTask: (g: Goal, taskId: string) => goalsRepository.linkTask(g, taskId),
  unlinkTask: (g: Goal, taskId: string) => goalsRepository.unlinkTask(g, taskId),
  moveToTrash: (g: Goal) => goalsRepository.softDelete(g.id, g.version),
  restore: (g: Goal) => goalsRepository.restore(g.id, g.version),
};
