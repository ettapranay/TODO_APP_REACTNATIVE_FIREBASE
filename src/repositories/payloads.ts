// Pure builders for Firestore write payloads. No React Native / Firebase imports: the SDK-specific bits are injected via
// `Env`, so the exact same code is exercised against the security rules in tests/ (web SDK) and in the app (RNFB).
import type {NoteInput} from '../models/note';
import type {Recurrence, TaskInput} from '../models/task';
import type {CategoryInput, ChecklistInput, FolderInput, ReminderInput, Preferences} from '../models/organization';

export interface Env {
  /** Firestore server-timestamp sentinel (resolves to request.time on the server). */
  serverTime: () => unknown;
  /** Date -> Firestore Timestamp. */
  toTimestamp: (d: Date) => unknown;
}

export const LIMITS = {
  title: 300,
  content: 200_000,
  description: 20_000,
  name: 100,
  tags: 50,
  tagLength: 40,
  subtasks: 100,
  checklistItems: 500,
  itemText: 500,
  color: 20,
};

const fail = (m: string): never => {
  throw new Error(`Invalid data: ${m}`);
};

const str = (v: unknown, field: string, max: number): string => {
  if (typeof v !== 'string') return fail(`${field} must be text`);
  const t = v;
  if (t.length > max) return fail(`${field} is too long (max ${max})`);
  return t;
};
const ts = (d: Date | null | undefined, env: Env) => (d == null ? null : env.toTimestamp(d));
const idOrNull = (v: unknown, field: string) => (v == null ? null : str(v, field, 64));

export function normalizeTags(tags: string[]): string[] {
  const out = Array.from(new Set(tags.map(t => t.trim().toLowerCase()).filter(Boolean)));
  if (out.length > LIMITS.tags) fail(`too many tags (max ${LIMITS.tags})`);
  out.forEach(t => {
    if (t.length > LIMITS.tagLength) fail(`tag too long (max ${LIMITS.tagLength})`);
  });
  return out;
}

function recurrencePayload(r: Recurrence | null, env: Env) {
  if (!r) return null;
  if (!Number.isInteger(r.interval) || r.interval < 1 || r.interval > 365) fail('recurrence interval must be 1-365');
  if (r.freq === 'custom' && !r.unit) fail('custom recurrence needs a unit');
  const p: Record<string, unknown> = {freq: r.freq, interval: r.interval};
  if (r.unit) p.unit = r.unit;
  if (r.byWeekday?.length) p.byWeekday = r.byWeekday.map(Number);
  if (r.until) p.until = env.toTimestamp(r.until);
  return p;
}

// ---- field converters per entity (only keys present in the input are converted) ----
type Conv = (v: any, env: Env) => unknown;
const noteConv: Record<string, Conv> = {
  title: v => str(v, 'title', LIMITS.title),
  content: v => str(v, 'content', LIMITS.content),
  contentFormat: v => (['plain', 'richtext', 'checklist'].includes(v) ? v : fail('contentFormat')),
  color: v => str(v, 'color', LIMITS.color),
  isPinned: v => !!v,
  isArchived: v => !!v,
  folderId: v => idOrNull(v, 'folderId'),
  categoryId: v => idOrNull(v, 'categoryId'),
  tags: v => normalizeTags(v),
};
const taskConv: Record<string, Conv> = {
  title: v => str(v, 'title', LIMITS.title),
  description: v => str(v, 'description', LIMITS.description),
  priority: v => (['low', 'medium', 'high', 'urgent'].includes(v) ? v : fail('priority')),
  status: v => (['pending', 'in_progress', 'completed', 'cancelled'].includes(v) ? v : fail('status')),
  startDate: (v, e) => ts(v, e),
  dueDate: (v, e) => ts(v, e),
  reminderAt: (v, e) => ts(v, e),
  recurrence: (v, e) => recurrencePayload(v, e),
  folderId: v => idOrNull(v, 'folderId'),
  categoryId: v => idOrNull(v, 'categoryId'),
  subtasks: (v: {id: string; title: string; done: boolean}[]) => {
    if (v.length > LIMITS.subtasks) fail('too many subtasks');
    return v.map(s => ({id: str(s.id, 'subtask id', 64), title: str(s.title, 'subtask title', LIMITS.title), done: !!s.done}));
  },
};
const nameConv: Record<string, Conv> = {
  name: v => {
    const n = str(v, 'name', LIMITS.name).trim();
    return n || fail('name is required');
  },
  color: v => str(v, 'color', LIMITS.color),
};
const checklistConv: Record<string, Conv> = {
  title: v => str(v, 'title', LIMITS.title),
  description: v => str(v, 'description', LIMITS.description),
  items: (v: {id: string; text: string; done: boolean; order: number}[]) => {
    if (v.length > LIMITS.checklistItems) fail('too many checklist items');
    return v.map(i => ({id: str(i.id, 'item id', 64), text: str(i.text, 'item text', LIMITS.itemText), done: !!i.done, order: Math.trunc(i.order)}));
  },
  moveCompleted: v => !!v,
  noteId: v => idOrNull(v, 'noteId'),
  folderId: v => idOrNull(v, 'folderId'),
};
const reminderConv: Record<string, Conv> = {
  targetType: v => (['task', 'note'].includes(v) ? v : fail('targetType')),
  targetId: v => str(v, 'targetId', 64),
  remindAt: (v: Date, e) => e.toTimestamp(v),
  snoozedUntil: (v, e) => ts(v, e),
  isActive: v => !!v,
  repeatFreq: v => (['none', 'daily', 'weekly', 'monthly', 'yearly'].includes(v) ? v : fail('repeatFreq')),
};

function convert(input: Record<string, unknown>, conv: Record<string, Conv>, env: Env) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (v === undefined) continue;
    const c = conv[k];
    if (!c) fail(`unknown field "${k}"`);
    out[k] = c(v, env);
  }
  return out;
}

// ---- create ----
export interface CreateMeta {
  /** Preserve the original creation time when pushing an offline-created record (must not be in the future). */
  createdAt?: Date;
  deviceId?: string;
}

function createBase(env: Env, meta?: CreateMeta) {
  return {
    createdAt: meta?.createdAt ? env.toTimestamp(meta.createdAt) : env.serverTime(),
    updatedAt: env.serverTime(),
    version: 1,
    isDeleted: false,
    deletedAt: null,
    ...(meta?.deviceId ? {deviceId: meta.deviceId} : {}),
  };
}

export function noteCreate(input: NoteInput, env: Env, meta?: CreateMeta) {
  return {
    title: '',
    content: '',
    contentFormat: 'plain',
    color: 'default',
    isPinned: false,
    isArchived: false,
    folderId: null,
    categoryId: null,
    tags: [],
    ...convert(input, noteConv, env),
    ...createBase(env, meta),
  };
}

export function taskCreate(input: TaskInput, env: Env, meta?: CreateMeta) {
  const base = {
    title: '',
    description: '',
    priority: 'medium',
    status: 'pending',
    startDate: null,
    dueDate: null,
    reminderAt: null,
    recurrence: null,
    folderId: null,
    categoryId: null,
    subtasks: [],
    ...convert(input, taskConv, env),
  } as Record<string, unknown>;
  const done = base.status === 'completed';
  return {
    ...base,
    isCompleted: done,
    completedAt: done ? env.serverTime() : null,
    ...createBase(env, meta),
  };
}

export const folderCreate = (input: FolderInput, env: Env, meta?: CreateMeta) => ({
  name: '',
  color: 'default',
  ...convert(input, nameConv, env),
  ...createBase(env, meta),
});
export const categoryCreate = folderCreate as (input: CategoryInput, env: Env, meta?: CreateMeta) => ReturnType<typeof folderCreate>;

export const checklistCreate = (input: ChecklistInput, env: Env, meta?: CreateMeta) => ({
  title: '',
  description: '',
  items: [],
  moveCompleted: false,
  noteId: null,
  folderId: null,
  ...convert(input, checklistConv, env),
  ...createBase(env, meta),
});

export const reminderCreate = (input: ReminderInput, env: Env, meta?: CreateMeta) => ({
  snoozedUntil: null,
  isActive: true,
  repeatFreq: 'none',
  ...convert(input, reminderConv, env),
  ...createBase(env, meta),
});

// ---- update ----
// Every update bumps `version` by exactly one relative to the version the caller READ. The security rules require that,
// so a stale write is rejected by the server instead of silently overwriting a newer change (see ConflictError).
function updateMeta(expectedVersion: number, env: Env) {
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) fail('expectedVersion');
  return {updatedAt: env.serverTime(), version: expectedVersion + 1};
}

export const noteUpdate = (patch: NoteInput, expectedVersion: number, env: Env) => ({
  ...convert(patch, noteConv, env),
  ...updateMeta(expectedVersion, env),
});

export function taskUpdate(patch: TaskInput, expectedVersion: number, env: Env) {
  const p = convert(patch, taskConv, env);
  const extra: Record<string, unknown> = {};
  if (patch.status !== undefined) {
    const done = patch.status === 'completed';
    extra.isCompleted = done;
    extra.completedAt = done ? env.serverTime() : null;
  }
  return {...p, ...extra, ...updateMeta(expectedVersion, env)};
}

export const folderUpdate = (patch: FolderInput, v: number, env: Env) => ({...convert(patch, nameConv, env), ...updateMeta(v, env)});
export const categoryUpdate = folderUpdate;
export const checklistUpdate = (patch: ChecklistInput, v: number, env: Env) => ({...convert(patch, checklistConv, env), ...updateMeta(v, env)});
export const reminderUpdate = (patch: ReminderInput, v: number, env: Env) => ({...convert(patch, reminderConv, env), ...updateMeta(v, env)});

export const softDeletePayload = (v: number, env: Env) => ({isDeleted: true, deletedAt: env.serverTime(), ...updateMeta(v, env)});
export const restorePayload = (v: number, env: Env) => ({isDeleted: false, deletedAt: null, ...updateMeta(v, env)});

// ---- preferences (single document users/{uid}/settings/preferences, no versioning) ----
export function preferencesPayload(p: Partial<Preferences>, env: Env) {
  const out: Record<string, unknown> = {};
  if (p.defaultNoteColor !== undefined) out.defaultNoteColor = str(p.defaultNoteColor, 'defaultNoteColor', LIMITS.color);
  if (p.defaultSort !== undefined) out.defaultSort = ['updatedAt', 'createdAt', 'title'].includes(p.defaultSort) ? p.defaultSort : fail('defaultSort');
  if (p.defaultTaskPriority !== undefined) out.defaultTaskPriority = ['low', 'medium', 'high', 'urgent'].includes(p.defaultTaskPriority) ? p.defaultTaskPriority : fail('defaultTaskPriority');
  if (p.trashRetentionDays !== undefined) out.trashRetentionDays = Number.isInteger(p.trashRetentionDays) && p.trashRetentionDays >= 1 && p.trashRetentionDays <= 365 ? p.trashRetentionDays : fail('trashRetentionDays');
  if (p.moveCompletedChecklistItems !== undefined) out.moveCompletedChecklistItems = !!p.moveCompletedChecklistItems;
  if (p.remindersEnabled !== undefined) out.remindersEnabled = !!p.remindersEnabled;
  if (p.defaultSnoozeMinutes !== undefined) out.defaultSnoozeMinutes = Number.isInteger(p.defaultSnoozeMinutes) && p.defaultSnoozeMinutes >= 1 && p.defaultSnoozeMinutes <= 1440 ? p.defaultSnoozeMinutes : fail('defaultSnoozeMinutes');
  out.updatedAt = env.serverTime();
  return out;
}
