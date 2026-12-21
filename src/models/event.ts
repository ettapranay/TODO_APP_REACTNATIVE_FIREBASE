import type {BaseEntity, Recurrence} from './common';

export interface Event extends BaseEntity {
  title: string;
  description: string;
  startAt: Date;
  endAt: Date; // must be >= startAt; enforced in the payload converter
  allDay: boolean;
  location: string;
  color: string;
  folderId: string | null;
  reminderAt: Date | null;
  recurrence: Recurrence | null;
}

export type EventInput = Partial<
  Pick<Event, 'title' | 'description' | 'startAt' | 'endAt' | 'allDay' | 'location' | 'color' | 'folderId' | 'reminderAt' | 'recurrence'>
>;
