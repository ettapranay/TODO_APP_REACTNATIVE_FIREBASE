import {habitsRepository} from '../../repositories';
import type {Habit, HabitInput} from '../../models/habit';
import type {PageRequest} from '../../models/common';
import {todayKey} from '../../utils/habits';

export const habitsService = {
  listActive: (page?: PageRequest) => habitsRepository.listActive(page),
  listArchived: (page?: PageRequest) => habitsRepository.listArchived(page),
  get: (id: string) => habitsRepository.get(id),
  create: (input: HabitInput) => habitsRepository.create(input),
  update: (id: string, patch: HabitInput, expectedVersion: number) => habitsRepository.update(id, patch, expectedVersion),
  toggleToday: (h: Habit, key: string = todayKey(new Date())) => habitsRepository.toggleEntry(h, key),
  archive: (h: Habit) => habitsRepository.update(h.id, {isArchived: true}, h.version),
  unarchive: (h: Habit) => habitsRepository.update(h.id, {isArchived: false}, h.version),
  moveToTrash: (h: Habit) => habitsRepository.softDelete(h.id, h.version),
  restore: (h: Habit) => habitsRepository.restore(h.id, h.version),
};
