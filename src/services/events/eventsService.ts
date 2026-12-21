import {eventsRepository, tasksRepository} from '../../repositories';
import type {Event, EventInput} from '../../models/event';
import {itemsInRange, type CalendarItem} from '../../utils/events';

export const eventsService = {
  list: () => eventsRepository.listEverything(),
  get: (id: string) => eventsRepository.get(id),
  create: (input: EventInput) => eventsRepository.create(input),
  update: (e: Pick<Event, 'id' | 'version'>, patch: EventInput) => eventsRepository.update(e.id, patch, e.version),
  remove: (e: Event) => eventsRepository.softDelete(e.id, e.version),
  restore: (e: Event) => eventsRepository.restore(e.id, e.version),

  /** Merged, occurrence-expanded events + due tasks for [rangeStart, rangeEnd). The one place calendar views get their data. */
  async itemsForRange(rangeStart: Date, rangeEnd: Date): Promise<CalendarItem[]> {
    const [events, tasks] = await Promise.all([eventsRepository.listEverything(), tasksRepository.listEverything()]);
    return itemsInRange(events, tasks, rangeStart, rangeEnd);
  },
};
