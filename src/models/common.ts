// Domain models use plain JS Dates. Firestore Timestamps are converted in the repository mappers.

export interface BaseEntity {
  id: string; // client-generated (stable across offline/online)
  createdAt: Date;
  updatedAt: Date;
  version: number; // optimistic-concurrency counter; every update must be exactly previous + 1
  isDeleted: boolean; // soft delete (trash)
  deletedAt: Date | null;
}

export type SortField = 'updatedAt' | 'createdAt' | 'title';
export type SortDirection = 'asc' | 'desc';

export type RecurrenceFreq = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';

/** Shared by Task and Event. */
export interface Recurrence {
  freq: RecurrenceFreq;
  interval: number; // every N units (1..365)
  unit?: 'day' | 'week' | 'month' | 'year'; // required for 'custom'
  byWeekday?: number[]; // 0=Sun..6=Sat, for weekly/custom-week
  until?: Date | null;
}

export interface Page<T> {
  items: T[];
  /** Opaque cursor; pass back to fetch the next page. null when there are no more pages. */
  cursor: unknown | null;
}

export interface PageRequest {
  pageSize?: number; // default 30, capped at 100 (free-tier read cost control)
  cursor?: unknown | null;
}

/** Thrown when an update is based on a stale `version` (someone else changed the document). */
export class ConflictError extends Error {
  constructor(message = 'The item was changed elsewhere. Reload and try again.') {
    super(message);
    this.name = 'ConflictError';
  }
}

export class NotSignedInError extends Error {
  constructor() {
    super('Not signed in');
    this.name = 'NotSignedInError';
  }
}

export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} not found`);
    this.name = 'NotFoundError';
  }
}

/** Thrown when completing a task whose dependencies (`dependsOn`) are not all completed yet. */
export class BlockedError extends Error {
  constructor(public readonly blockingTitles: string[]) {
    super(`Blocked by: ${blockingTitles.join(', ')}`);
    this.name = 'BlockedError';
  }
}
