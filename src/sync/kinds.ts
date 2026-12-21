// Shared description of the synchronised entity kinds. Pure (no React Native / Firebase imports).
export type EntityKind = 'note' | 'task' | 'checklist' | 'folder' | 'category' | 'habit' | 'goal' | 'project' | 'event';
export const KINDS: EntityKind[] = ['note', 'task', 'checklist', 'folder', 'category', 'habit', 'goal', 'project', 'event'];

export const COLLECTION: Record<EntityKind, string> = {
  note: 'notes',
  task: 'tasks',
  checklist: 'checklists',
  folder: 'folders',
  category: 'categories',
  habit: 'habits',
  goal: 'goals',
  project: 'projects',
  event: 'events',
};

const BASE_FIELDS = ['createdAt', 'updatedAt', 'version', 'isDeleted', 'deletedAt'];

/** Exactly the fields stored in a Firestore document of each kind (= the key sets the security rules accept). */
export const REMOTE_FIELDS: Record<EntityKind, string[]> = {
  note: ['title', 'content', 'contentFormat', 'color', 'isPinned', 'isArchived', 'folderId', 'categoryId', 'tags', ...BASE_FIELDS],
  task: [
    'title', 'description', 'priority', 'status', 'isCompleted', 'startDate', 'dueDate', 'reminderAt', 'recurrence',
    'folderId', 'categoryId', 'projectId', 'subtasks', 'dependsOn', 'boardColumn', 'completedAt', ...BASE_FIELDS,
  ],
  checklist: ['title', 'description', 'items', 'moveCompleted', 'noteId', 'folderId', ...BASE_FIELDS],
  folder: ['name', 'color', ...BASE_FIELDS],
  category: ['name', 'color', ...BASE_FIELDS],
  habit: ['title', 'description', 'frequency', 'byWeekday', 'byMonthday', 'color', 'folderId', 'isArchived', 'entries', ...BASE_FIELDS],
  goal: ['title', 'description', 'targetDate', 'status', 'progressMode', 'manualProgressPercent', 'linkedTaskIds', 'folderId', ...BASE_FIELDS],
  project: ['name', 'color', ...BASE_FIELDS],
  event: ['title', 'description', 'startAt', 'endAt', 'allDay', 'location', 'color', 'folderId', 'reminderAt', 'recurrence', ...BASE_FIELDS],
};

/** Text-like fields: if both devices changed them differently the automatic merge keeps the server text and saves a copy of the local one. */
export const TEXT_FIELDS: Record<EntityKind, string[]> = {
  note: ['title', 'content'],
  task: ['title', 'description', 'subtasks'],
  checklist: ['title', 'description', 'items'],
  folder: ['name'],
  category: ['name'],
  habit: ['title', 'description'],
  goal: ['title', 'description'],
  project: ['name'],
  event: ['title', 'description'],
};

/** A synchronised record as the app sees it (domain model + sync-independent fields). */
export type Entity = {id: string; version: number; createdAt: Date; updatedAt: Date; isDeleted: boolean; deletedAt: Date | null} & Record<string, unknown>;

/**
 * Defaults for fields added to a kind AFTER records already existed (e.g. a task created before `projectId` /
 * `dependsOn` / `boardColumn` existed). Applied on every read so old records behave exactly like a freshly created one -
 * without a one-off migration that has to touch every stored row (local AND remote) the moment the field is introduced.
 */
const DEFAULTS: Partial<Record<EntityKind, Record<string, unknown>>> = {
  task: {projectId: null, dependsOn: [], boardColumn: 'todo'},
};
export function withDefaults<T extends Record<string, unknown>>(kind: EntityKind, e: T): T {
  const d = DEFAULTS[kind];
  if (!d) return e;
  const missing = Object.keys(d).filter(k => e[k] === undefined);
  return missing.length ? ({...e, ...Object.fromEntries(missing.map(k => [k, d[k]]))} as T) : e;
}

// ---- JSON (de)serialisation that keeps Dates exact, including nested ones (recurrence.until) ----
export const toJson = (e: unknown): string => JSON.stringify(e, (_k, v) => v);
export function stringify(e: unknown): string {
  return JSON.stringify(e, function (this: Record<string, unknown>, key: string, value: unknown) {
    const raw = this[key];
    return raw instanceof Date ? {$d: raw.getTime()} : value;
  });
}
export function parse<T = Entity>(json: string): T {
  return JSON.parse(json, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) && typeof v.$d === 'number' && Object.keys(v).length === 1 ? new Date(v.$d) : v)) as T;
}

/** Structural equality for entity field values (Dates by time, arrays and plain objects deeply). */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (a == null || b == null) return a == null && b == null;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => sameValue(x, b[i]));
  if (typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a as object).filter(k => (a as Record<string, unknown>)[k] !== undefined);
    const kb = Object.keys(b as object).filter(k => (b as Record<string, unknown>)[k] !== undefined);
    return ka.length === kb.length && ka.every(k => sameValue((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
  }
  return false;
}

/** Picks the remote fields out of an entity (drops `id`, local-only data and anything unknown). */
export function remoteFieldsOf(kind: EntityKind, e: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of REMOTE_FIELDS[kind]) if (e[f] !== undefined) out[f] = e[f];
  return out;
}
