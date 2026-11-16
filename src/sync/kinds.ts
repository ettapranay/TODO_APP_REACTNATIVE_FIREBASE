// Shared description of the five synchronised entity kinds. Pure (no React Native / Firebase imports).
export type EntityKind = 'note' | 'task' | 'checklist' | 'folder' | 'category';
export const KINDS: EntityKind[] = ['note', 'task', 'checklist', 'folder', 'category'];

export const COLLECTION: Record<EntityKind, string> = {
  note: 'notes',
  task: 'tasks',
  checklist: 'checklists',
  folder: 'folders',
  category: 'categories',
};

const BASE_FIELDS = ['createdAt', 'updatedAt', 'version', 'isDeleted', 'deletedAt'];

/** Exactly the fields stored in a Firestore document of each kind (= the key sets the security rules accept). */
export const REMOTE_FIELDS: Record<EntityKind, string[]> = {
  note: ['title', 'content', 'contentFormat', 'color', 'isPinned', 'isArchived', 'folderId', 'categoryId', 'tags', ...BASE_FIELDS],
  task: ['title', 'description', 'priority', 'status', 'isCompleted', 'startDate', 'dueDate', 'reminderAt', 'recurrence', 'folderId', 'categoryId', 'subtasks', 'completedAt', ...BASE_FIELDS],
  checklist: ['title', 'description', 'items', 'moveCompleted', 'noteId', 'folderId', ...BASE_FIELDS],
  folder: ['name', 'color', ...BASE_FIELDS],
  category: ['name', 'color', ...BASE_FIELDS],
};

/** Text-like fields: if both devices changed them differently the automatic merge keeps the server text and saves a copy of the local one. */
export const TEXT_FIELDS: Record<EntityKind, string[]> = {
  note: ['title', 'content'],
  task: ['title', 'description', 'subtasks'],
  checklist: ['title', 'description', 'items'],
  folder: ['name'],
  category: ['name'],
};

/** A synchronised record as the app sees it (domain model + sync-independent fields). */
export type Entity = {id: string; version: number; createdAt: Date; updatedAt: Date; isDeleted: boolean; deletedAt: Date | null} & Record<string, unknown>;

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
